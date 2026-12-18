import { getDB } from "../db";
import logger from "../../../utils/logger.js";
import { parseTxId, linkTotals } from "../../../utils/transactionLinks";

/**
 * Related transactions (e.g. an expense and the transfers that paid it back).
 *
 * GET    /api/transaction-links?id=identifier|vendor
 *        → { group: { id, members: [...], totals: { out, in, net } } | null }
 * POST   /api/transaction-links  { ids: ["identifier|vendor", ...] }
 *        Links the transactions together. Groups they already belong to are
 *        merged into one. → { group }
 * DELETE /api/transaction-links  { id: "identifier|vendor" }
 *        Removes the transaction from its group; a group left with one member
 *        is removed. → { removed: true }
 */

const MAX_GROUP = 50;

async function loadGroup(client, groupId) {
    const { rows } = await client.query(
        `SELECT t.identifier, t.vendor, t.date, t.name, t.price, t.category, t.notes, t.transaction_type,
                vc.nickname AS vendor_nickname
         FROM transaction_links l
         JOIN transactions t ON t.identifier = l.identifier AND t.vendor = l.vendor
         LEFT JOIN card_ownership co ON t.vendor = co.vendor AND t.account_number = co.account_number
         LEFT JOIN vendor_credentials vc ON co.credential_id = vc.id
         WHERE l.group_id = $1
         ORDER BY t.date, t.price`,
        [groupId],
    );
    return { id: groupId, members: rows, totals: linkTotals(rows) };
}

// Remove groups that no longer link anything (fewer than two members).
async function pruneGroups(client, groupIds) {
    const ids = [...new Set(groupIds)].filter((x) => Number.isInteger(x));
    if (!ids.length) return;
    await client.query(
        `DELETE FROM transaction_link_groups g
         WHERE g.id = ANY($1::int[])
           AND (SELECT COUNT(*) FROM transaction_links l WHERE l.group_id = g.id) < 2`,
        [ids],
    );
}

async function getHandler(req, res, client) {
    const tx = parseTxId(req.query.id);
    if (!tx) return res.status(400).json({ error: "id must be identifier|vendor" });
    const { rows } = await client.query(
        "SELECT group_id FROM transaction_links WHERE identifier = $1 AND vendor = $2",
        [tx.identifier, tx.vendor],
    );
    if (!rows.length) return res.status(200).json({ group: null });
    const group = await loadGroup(client, rows[0].group_id);
    // a lone member (its partners were deleted) is not a link
    return res.status(200).json({ group: group.members.length >= 2 ? group : null });
}

async function postHandler(req, res, client) {
    const raw = Array.isArray(req.body?.ids) ? req.body.ids : null;
    if (!raw) return res.status(400).json({ error: "ids must be an array of identifier|vendor" });
    const parsed = raw.map(parseTxId);
    if (parsed.some((x) => !x)) return res.status(400).json({ error: "every id must be identifier|vendor" });
    const unique = [...new Map(parsed.map((t) => [`${t.identifier}|${t.vendor}`, t])).values()];
    if (unique.length < 2) return res.status(400).json({ error: "link needs at least two different transactions" });
    if (unique.length > MAX_GROUP) return res.status(400).json({ error: `at most ${MAX_GROUP} transactions in one link` });

    const identifiers = unique.map((t) => t.identifier);
    const vendors = unique.map((t) => t.vendor);

    await client.query("BEGIN");
    try {
        const found = await client.query(
            `SELECT t.identifier, t.vendor, l.group_id
             FROM unnest($1::text[], $2::text[]) AS k(identifier, vendor)
             JOIN transactions t ON t.identifier = k.identifier AND t.vendor = k.vendor
             LEFT JOIN transaction_links l ON l.identifier = t.identifier AND l.vendor = t.vendor
             FOR UPDATE OF t`,
            [identifiers, vendors],
        );
        if (found.rows.length !== unique.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ error: "one or more transactions were not found" });
        }

        const existing = [...new Set(found.rows.map((r) => r.group_id).filter((g) => g !== null))].sort((a, b) => a - b);
        let groupId;
        if (existing.length) {
            groupId = existing[0];
            // merge other groups into the first one
            if (existing.length > 1) {
                await client.query(
                    "UPDATE transaction_links SET group_id = $1 WHERE group_id = ANY($2::int[])",
                    [groupId, existing.slice(1)],
                );
                await client.query("DELETE FROM transaction_link_groups WHERE id = ANY($1::int[])", [existing.slice(1)]);
            }
        } else {
            const g = await client.query("INSERT INTO transaction_link_groups DEFAULT VALUES RETURNING id");
            groupId = g.rows[0].id;
        }

        const total = await client.query(
            `SELECT COUNT(*)::int AS n FROM (
                SELECT identifier, vendor FROM transaction_links WHERE group_id = $1
                UNION
                SELECT * FROM unnest($2::text[], $3::text[])
             ) x`,
            [groupId, identifiers, vendors],
        );
        if (total.rows[0].n > MAX_GROUP) {
            await client.query("ROLLBACK");
            return res.status(400).json({ error: `at most ${MAX_GROUP} transactions in one link` });
        }

        await client.query(
            `INSERT INTO transaction_links (group_id, identifier, vendor)
             SELECT $1, k.identifier, k.vendor FROM unnest($2::text[], $3::text[]) AS k(identifier, vendor)
             ON CONFLICT (identifier, vendor) DO UPDATE SET group_id = EXCLUDED.group_id`,
            [groupId, identifiers, vendors],
        );
        await client.query("COMMIT");
        return res.status(200).json({ group: await loadGroup(client, groupId) });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => { });
        throw error;
    }
}

async function deleteHandler(req, res, client) {
    const tx = parseTxId(req.body?.id);
    if (!tx) return res.status(400).json({ error: "id must be identifier|vendor" });
    await client.query("BEGIN");
    try {
        const del = await client.query(
            "DELETE FROM transaction_links WHERE identifier = $1 AND vendor = $2 RETURNING group_id",
            [tx.identifier, tx.vendor],
        );
        if (del.rows.length) await pruneGroups(client, [del.rows[0].group_id]);
        await client.query("COMMIT");
        return res.status(200).json({ removed: del.rows.length > 0 });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => { });
        throw error;
    }
}

export default async function handler(req, res) {
    if (!["GET", "POST", "DELETE"].includes(req.method)) {
        res.setHeader("Allow", ["GET", "POST", "DELETE"]);
        return res.status(405).json({ error: `Method ${req.method} not allowed` });
    }
    const client = await getDB();
    try {
        if (req.method === "GET") return await getHandler(req, res, client);
        if (req.method === "POST") return await postHandler(req, res, client);
        return await deleteHandler(req, res, client);
    } catch (error) {
        logger.error({ error: error.message }, "[transaction-links] request failed");
        return res.status(500).json({ error: "Internal Server Error" });
    } finally {
        client.release();
    }
}
