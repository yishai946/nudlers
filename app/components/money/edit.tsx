import React, { useCallback, useEffect, useId, useMemo, useState } from "react";
import LinkRounded from "@mui/icons-material/LinkRounded";
import s from "./money.module.css";
import { iso } from "./useMoney";
import { catLabel, isCardBill } from "../../utils/money";
import { dm, fmt, nice, sgn } from "./ui";

// Editing from the money screens. Each change goes through the app's own
// endpoints, and every screen reloads after a save.

export interface Tx {
    identifier: string;
    vendor: string;
    date: string;
    name: string;
    price: number | string;
    category?: string | null;
    notes?: string | null;
    flow_type?: string | null;
    vendor_nickname?: string | null;
    link_group_id?: number | null;
}

interface LinkGroup {
    id: number;
    members: Tx[];
    totals: { out: number; in: number; net: number };
}

const refresh = () => window.dispatchEvent(new CustomEvent("dataRefresh"));

async function send(url: string, method: string, body: unknown): Promise<void> {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) {
        let msg = `${r.status}`;
        try { const j = await r.json(); msg = j?.type === "VAULT_LOCKED" ? "הכספת נעולה. פתח אותה ונסה שוב." : j?.error || msg; } catch { /* keep status */ }
        throw new Error(msg);
    }
}

let catCache: Promise<string[]> | null = null;
const loadCategories = () =>
    (catCache ||= fetch("/api/categories")
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: Array<string | { name?: string }>) => rows.map((x) => (typeof x === "string" ? x : x?.name || "")).filter(Boolean))
        .catch(() => []));

/* ---------- edit one transaction ---------- */
export const TxEditor: React.FC<{ tx: Tx; onClose: () => void }> = ({ tx, onClose }) => {
    const id = useId();
    const price = Number(tx.price) || 0;
    const [name, setName] = useState(tx.name);
    const [amount, setAmount] = useState(String(Math.abs(price)));
    const [income, setIncome] = useState(price > 0);
    const [category, setCategory] = useState(tx.category || "");
    const [date, setDate] = useState(String(tx.date).slice(0, 10));
    const [notes, setNotes] = useState(tx.notes || "");
    const [cats, setCats] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    useEffect(() => { loadCategories().then(setCats); }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const save = async () => {
        const a = Number(amount.replace(/,/g, ""));
        if (!name.trim()) return setErr("צריך שם");
        if (!Number.isFinite(a)) return setErr("הסכום לא תקין");
        const body: Record<string, unknown> = {};
        if (name.trim() !== tx.name) body.name = name.trim();
        const signed = income ? Math.abs(a) : -Math.abs(a);
        if (signed !== price) body.price = signed;
        if ((category || "") !== (tx.category || "")) body.category = category || null;
        if (date !== String(tx.date).slice(0, 10)) body.date = date;
        if ((notes || "") !== (tx.notes || "")) body.notes = notes;
        if (!Object.keys(body).length) return onClose();
        setBusy(true);
        setErr(null);
        try {
            await send(`/api/transactions/${encodeURIComponent(`${tx.identifier}|${tx.vendor}`)}`, "PUT", body);
            refresh();
            onClose();
        } catch (e) {
            setErr(e instanceof Error ? e.message : "השמירה נכשלה");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={s.sheetBack} onClick={onClose}>
            <div className={s.sheet} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onClick={(e) => e.stopPropagation()}>
                <h2 id={`${id}-t`} className={s.sheetTitle}>עריכת עסקה</h2>
                <label className={s.field}><span>שם</span><input id={`${id}-name`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
                <div className={s.fieldRow}>
                    <label className={s.field}><span>סכום</span><input id={`${id}-amt`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
                    <div className={s.seg} role="group" aria-label="סוג">
                        <button type="button" aria-pressed={!income} onClick={() => setIncome(false)}>הוצאה</button>
                        <button type="button" aria-pressed={income} onClick={() => setIncome(true)}>הכנסה</button>
                    </div>
                </div>
                <label className={s.field}><span>קטגוריה</span>
                    <input id={`${id}-cat`} list={`${id}-cats`} value={category} onChange={(e) => setCategory(e.target.value)} />
                    <datalist id={`${id}-cats`}>{cats.map((c) => <option key={c} value={c} />)}</datalist>
                </label>
                <label className={s.field}><span>תאריך</span><input id={`${id}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
                <label className={s.field}><span>תווית</span><input id={`${id}-note`} value={notes} placeholder="למשל: מתנה, עבודה, טיול" onChange={(e) => setNotes(e.target.value)} /></label>
                <LinkSection tx={tx} />
                {err && <div className={s.err}>{err}</div>}
                <div className={s.sheetActions}>
                    <button type="button" className={s.btnMain} disabled={busy} onClick={save}>{busy ? "שומר…" : "לשמור"}</button>
                    <button type="button" className={s.btn} onClick={onClose}>ביטול</button>
                </div>
                <p className={s.sub}>שינוי קטגוריה כאן חל רק על העסקה הזאת.</p>
            </div>
        </div>
    );
};

/* ---------- related transactions (an expense and the transfers that paid it back) ---------- */
const txKey = (t: Pick<Tx, "identifier" | "vendor">) => `${t.identifier}|${t.vendor}`;
const DAY = 24 * 60 * 60 * 1000;
const PICK_WINDOW_DAYS = 60;

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
    const r = await fetch(url, { cache: "no-store", ...init });
    if (!r.ok) {
        let msg = `${r.status}`;
        try { const j = await r.json(); msg = j?.type === "VAULT_LOCKED" ? "הכספת נעולה. פתח אותה ונסה שוב." : j?.error || msg; } catch { /* keep status */ }
        throw new Error(msg);
    }
    return r.json() as Promise<T>;
}

// What the linked transactions came to, in words.
export function linkSummary(t: LinkGroup["totals"]): string {
    if (t.out > 0 && t.in > 0) {
        const tail = t.net < 0 ? `עלה לך בפועל ${fmt(-t.net)} ₪` : t.net > 0 ? `קיבלת ${fmt(t.net)} ₪ יותר ממה שיצא` : "יצא מאוזן";
        return `יצא ${fmt(t.out)} ₪ · חזר ${fmt(t.in)} ₪ · ${tail}`;
    }
    return t.out > 0 ? `יצא ${fmt(t.out)} ₪ בסך הכול` : `נכנס ${fmt(t.in)} ₪ בסך הכול`;
}

const LinkSection: React.FC<{ tx: Tx }> = ({ tx }) => {
    const self = txKey(tx);
    const [group, setGroup] = useState<LinkGroup | null | undefined>(undefined);
    const [picking, setPicking] = useState(false);
    const [q, setQ] = useState("");
    const [cands, setCands] = useState<Tx[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [err, setErr] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const j = await getJson<{ group: LinkGroup | null }>(`/api/transaction-links?id=${encodeURIComponent(self)}`);
            setGroup(j.group);
        } catch (e) {
            setGroup(null);
            setErr(`לא הצלחתי לטעון קישורים (${e instanceof Error ? e.message : "error"}).`);
        }
    }, [self]);
    useEffect(() => {
        const t = setTimeout(load, 0);
        return () => clearTimeout(t);
    }, [load]);

    // Candidates: transactions up to 60 days around this one, opposite direction first.
    useEffect(() => {
        if (!picking) return;
        const d = new Date(String(tx.date).slice(0, 10) + "T00:00:00").getTime();
        const from = iso(new Date(d - PICK_WINDOW_DAYS * DAY));
        const to = iso(new Date(d + PICK_WINDOW_DAYS * DAY));
        const needle = q.trim();
        const timer = setTimeout(async () => {
            try {
                const j = await getJson<Tx[] | { items?: Tx[] }>(`/api/transactions?startDate=${from}&endDate=${to}&limit=300&sortBy=date&sortOrder=desc${needle ? `&q=${encodeURIComponent(needle)}` : ""}`);
                setCands(Array.isArray(j) ? j : j?.items || []);
                setErr(null);
            } catch (e) {
                setErr(`לא הצלחתי לטעון עסקאות (${e instanceof Error ? e.message : "error"}).`);
            }
        }, needle ? 300 : 0);
        return () => clearTimeout(timer);
    }, [picking, q, tx.date]);

    const members = group?.members || [];
    const others = members.filter((m) => txKey(m) !== self);
    const inGroup = new Set(members.map(txKey));
    const myPrice = Number(tx.price) || 0;
    const options = useMemo(() => {
        const list = (cands || []).filter((c) => txKey(c) !== self && !inGroup.has(txKey(c)) && c.flow_type !== "card_settlement" && !isCardBill(c.name));
        const opposite = (c: Tx) => (Number(c.price) || 0) * myPrice < 0;
        const d0 = new Date(String(tx.date).slice(0, 10)).getTime();
        const dist = (c: Tx) => Math.abs(new Date(String(c.date).slice(0, 10)).getTime() - d0);
        return list.sort((a, b) => Number(opposite(b)) - Number(opposite(a)) || dist(a) - dist(b)).slice(0, 40);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cands, group, self, myPrice, tx.date]);

    const link = async (c: Tx) => {
        setBusy(txKey(c));
        setErr(null);
        try {
            const j = await getJson<{ group: LinkGroup }>("/api/transaction-links", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [self, txKey(c)] }),
            });
            setGroup(j.group);
            refresh();
        } catch (e) {
            setErr(`הקישור נכשל (${e instanceof Error ? e.message : "error"}).`);
        } finally {
            setBusy(null);
        }
    };
    const unlink = async (m: Tx) => {
        setBusy(txKey(m));
        setErr(null);
        try {
            // with two members, removing the other one ends the link for both
            await send("/api/transaction-links", "DELETE", { id: txKey(m) });
            await load();
            refresh();
        } catch (e) {
            setErr(`ביטול הקישור נכשל (${e instanceof Error ? e.message : "error"}).`);
        } finally {
            setBusy(null);
        }
    };

    const row = (t: Tx, action: React.ReactNode) => {
        const p = Number(t.price) || 0;
        const d = new Date(String(t.date).slice(0, 10) + "T00:00:00");
        return (
            <>
                <span className={s.date}><small>{t.vendor_nickname || ""}</small><b>{dm(d)}</b></span>
                <span className={s.evName}>
                    <span>{nice(t.name)}</span>
                    {t.category || t.notes ? <small>{catLabel(t.category || "")}{t.notes ? ` · ${t.notes}` : ""}</small> : null}
                </span>
                <span className={s.linkEnd}>
                    <span className={s.amt} style={{ color: p > 0 ? "var(--m-in)" : undefined }}>{sgn(p)}</span>
                    {action}
                </span>
            </>
        );
    };

    if (group === undefined) return null;
    return (
        <section className={s.links} aria-label="עסקאות קשורות">
            <div className={s.linksHead}>
                <LinkRounded fontSize="small" aria-hidden />
                <b>עסקאות קשורות</b>
            </div>
            {others.length > 0 ? (
                <>
                    {others.map((m) => (
                        <div key={txKey(m)} className={s.evRow}>
                            {row(m, (
                                <button type="button" className={s.unlink} disabled={busy === txKey(m)} onClick={() => unlink(m)} aria-label={`לבטל את הקישור ל${nice(m.name)}`}>
                                    {busy === txKey(m) ? "…" : "×"}
                                </button>
                            ))}
                        </div>
                    ))}
                    {group && <div className={s.linkTotals}>{linkSummary(group.totals)}</div>}
                </>
            ) : (
                <p className={s.sub}>למשל: שילמת על משהו וחברים החזירו לך. אפשר לקשר כמה העברות לאותה הוצאה.</p>
            )}
            {err && <div className={s.err}>{err}</div>}
            {!picking ? (
                <button type="button" className={s.btn} onClick={() => setPicking(true)}>+ לקשר עסקה</button>
            ) : (
                <div className={s.picker}>
                    <input className={s.search} type="search" autoFocus placeholder={`חיפוש בחודשיים סביב ${dm(new Date(String(tx.date).slice(0, 10) + "T00:00:00"))}`} aria-label="חיפוש עסקה לקישור" value={q} onChange={(e) => setQ(e.target.value)} />
                    {cands === null && !err && <p className={s.sub}>טוען…</p>}
                    {options.map((c) => (
                        <button key={txKey(c)} type="button" className={s.txRow} disabled={busy !== null} onClick={() => link(c)}>
                            {row(c, busy === txKey(c) ? <span className={s.sub}>…</span> : null)}
                        </button>
                    ))}
                    {cands !== null && !options.length && <p className={s.sub}>לא נמצאו עסקאות{q ? " שמתאימות לחיפוש" : ""}.</p>}
                    <button type="button" className={s.linkBtn} onClick={() => { setPicking(false); setQ(""); }}>סיימתי לקשר</button>
                </div>
            )}
            <p className={s.sub}>קישור נשמר מיד, בלי ללחוץ "לשמור".</p>
        </section>
    );
};

/* ---------- this month's transactions, tap to edit ---------- */
export const MonthTransactions: React.FC<{ from: Date; to: Date }> = ({ from, to }) => {
    const [rows, setRows] = useState<Tx[] | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [q, setQ] = useState("");
    const [all, setAll] = useState(false);
    const [edit, setEdit] = useState<Tx | null>(null);
    const load = useCallback(async () => {
        try {
            // no-store: after an edit or a link the list must not come from the browser cache
            const r = await fetch(`/api/transactions?startDate=${iso(from)}&endDate=${iso(to)}&limit=500&sortBy=date&sortOrder=desc`, { cache: "no-store" });
            if (r.status === 401) { setErr("הכספת נעולה. פתח אותה כדי לראות ולערוך עסקאות."); return; }
            if (!r.ok) throw new Error(String(r.status));
            const j = await r.json();
            setRows(Array.isArray(j) ? j : j?.items || []);
            setErr(null);
        } catch (e) {
            setErr(`לא הצלחתי לטעון עסקאות (${e instanceof Error ? e.message : "error"}).`);
        }
    }, [from, to]);
    useEffect(() => {
        const t = setTimeout(load, 0);
        window.addEventListener("dataRefresh", load);
        return () => { clearTimeout(t); window.removeEventListener("dataRefresh", load); };
    }, [load]);
    const list = useMemo(() => {
        const base = (rows || []).filter((t) => t.flow_type !== "card_settlement" && t.flow_type !== "internal_transfer" && !isCardBill(t.name));
        const needle = q.trim().toLowerCase();
        return needle ? base.filter((t) => `${t.name} ${t.category || ""} ${t.notes || ""}`.toLowerCase().includes(needle)) : base;
    }, [rows, q]);
    const shown = all ? list : list.slice(0, 12);
    return (
        <section className={s.card}>
            <div className={s.cardHead}><h2>עסקאות החודש</h2><span className={s.sub}>לחיצה פותחת עריכה</span></div>
            {err && <div className={s.err}>{err}</div>}
            {rows && (
                <>
                    <input className={s.search} type="search" placeholder="חיפוש לפי שם, קטגוריה או תווית" aria-label="חיפוש עסקאות" value={q} onChange={(e) => setQ(e.target.value)} />
                    {shown.map((t) => {
                        const p = Number(t.price) || 0;
                        const d = new Date(String(t.date).slice(0, 10) + "T00:00:00");
                        return (
                            <button key={`${t.identifier}|${t.vendor}`} type="button" className={s.txRow} onClick={() => setEdit(t)}>
                                <span className={s.date}><small>{t.vendor_nickname || ""}</small><b>{dm(d)}</b></span>
                                <span className={s.evName}>
                                    <span>{nice(t.name)}</span>
                                    <small>
                                        {t.link_group_id ? <LinkRounded className={s.linkIcon} aria-label="קשורה לעסקאות אחרות" /> : null}
                                        {catLabel(t.category || "")}{t.notes ? ` · ${t.notes}` : ""}
                                    </small>
                                </span>
                                <span className={s.amt} style={{ color: p > 0 ? "var(--m-in)" : undefined }}>{sgn(p)}</span>
                            </button>
                        );
                    })}
                    {!list.length && <p className={s.sub}>אין עסקאות{q ? " שמתאימות לחיפוש" : ""}.</p>}
                    {list.length > 12 && <button type="button" className={s.btn} style={{ marginTop: 8 }} onClick={() => setAll(!all)}>{all ? "להציג פחות" : `להציג את כל ${list.length}`}</button>}
                </>
            )}
            {edit && <TxEditor tx={edit} onClose={() => setEdit(null)} />}
        </section>
    );
};

/* ---------- "this is a one-off" for a fixed charge ---------- */
export const OneTimeButton: React.FC<{ name: string; amount: number }> = ({ name, amount }) => {
    const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
    const mark = async (undo = false) => {
        setState("busy");
        try {
            await send("/api/reports/non-recurring-exclusions", undo ? "DELETE" : "POST", { name });
            setState(undo ? "idle" : "done");
            refresh();
        } catch {
            setState("error");
        }
    };
    if (state === "done")
        return <button type="button" className={s.linkBtn} onClick={() => mark(true)}>סומן כחד־פעמי · לבטל</button>;
    return (
        <button type="button" className={s.linkBtn} disabled={state === "busy"} onClick={() => mark()} aria-label={`לסמן את ${nice(name)} (${fmt(amount)} ₪) כחד־פעמי`}>
            {state === "error" ? "לא הצליח, לנסות שוב" : state === "busy" ? "מסמן…" : "זה חד־פעמי"}
        </button>
    );
};
