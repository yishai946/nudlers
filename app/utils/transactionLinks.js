/**
 * Helpers for related transactions (see pages/api/transaction-links).
 */

/** "identifier|vendor" → { identifier, vendor }, or null when malformed. */
export function parseTxId(id) {
    if (typeof id !== "string") return null;
    const cut = id.lastIndexOf("|");
    if (cut <= 0 || cut === id.length - 1) return null;
    const identifier = id.slice(0, cut);
    const vendor = id.slice(cut + 1);
    if (identifier.length > 50 || vendor.length > 50) return null;
    return { identifier, vendor };
}

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * What a group of related transactions comes to.
 * out: money that left (positive number), in: money that came back,
 * net: in - out (negative = it still cost you, positive = you got back more).
 */
export function linkTotals(rows) {
    let out = 0;
    let inn = 0;
    for (const r of rows || []) {
        const p = Number(r?.price) || 0;
        if (p < 0) out += -p;
        else inn += p;
    }
    return { out: round2(out), in: round2(inn), net: round2(inn - out) };
}
