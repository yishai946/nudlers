// Pure helpers for the "שקל" money screens: spending by category without fixed
// charges, budget lines (set or proposed), upcoming events, the money-flow split
// and the attention list. Nothing here fetches or writes data.

import type { Cashflow, MoneyEvent, RecurringRow } from "./cashflow";
import { day0, parseLocalDate } from "./cashflow";
import { CARD_SETTLEMENT_RULES } from "./flowClassification";

const BILL_RX = CARD_SETTLEMENT_RULES.map((r: { pattern: string }) => new RegExp(r.pattern, "i"));
/** A bank debit that pays a credit card bill. Its purchases already show from the card, so the screens leave it out. */
export const isCardBill = (name: string) => BILL_RX.some((rx: RegExp) => rx.test(name || ""));

export interface DescRow {
    description?: string | null;
    category?: string | null;
    amount?: number | string | null;
    transaction_count?: number | string | null;
}

export interface CatSpend {
    category: string;
    amount: number;
    count: number;
    top: Array<{ name: string; amount: number }>;
}

export interface BudgetRow {
    category: string;
    budget_limit: number | string;
}

export interface BudgetLine {
    category: string;
    spent: number;
    limit: number;
    proposed: boolean;
}

export interface Upcoming {
    date: Date;
    name: string;
    amount: number; // signed
    kind: "income" | "fixed" | "card";
}

export interface Anomaly {
    id: number | string;
    type: string;
    severity: string;
    title?: string | null;
    body?: string | null;
    payload?: Record<string, unknown> | null;
}

export interface AccountRow {
    vendor: string;
    nickname?: string;
    balance?: number | string | null;
    balance_updated_at?: string | null;
    metadata?: { is_bank?: boolean };
}

export type AlertLevel = "warn" | "error" | "info";
export interface Alert {
    key: string;
    level: AlertLevel;
    tag: string;
    title: string;
    body: string;
    action?: { label: string; view: string };
}

const num = (v: unknown): number => {
    const x = typeof v === "number" ? v : parseFloat(String(v ?? ""));
    return Number.isFinite(x) ? x : 0;
};
export const normName = (s: string) => s.replace(/["'׳״]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
export const catLabel = (c: string) => (c === "Uncategorized" || !c ? "ללא קטגוריה" : c);

/** Spending per category from description rows, leaving out fixed (recurring) charges. */
export function spendByCategory(rows: DescRow[], fixedNames: string[]): CatSpend[] {
    const fixed = new Set(fixedNames.map(normName));
    const isFixed = (d: string) => {
        const n = normName(d);
        if (fixed.has(n)) return true;
        for (const f of fixed) if (f.length > 5 && (n.startsWith(f) || f.startsWith(n))) return true;
        return false;
    };
    const map = new Map<string, CatSpend>();
    rows.forEach((r) => {
        const amt = -num(r.amount);
        const desc = String(r.description || "");
        const cat = String(r.category || "Uncategorized");
        if (!desc || cat === "Bank" || cat === "Income" || isFixed(desc)) return;
        const c = map.get(cat) || { category: cat, amount: 0, count: 0, top: [] };
        c.amount += amt;
        c.count += num(r.transaction_count) || 1;
        if (amt > 0) c.top.push({ name: desc, amount: amt });
        map.set(cat, c);
    });
    return [...map.values()]
        .filter((c) => c.amount > 0.5)
        .map((c) => ({ ...c, top: c.top.sort((a, b) => b.amount - a.amount).slice(0, 3) }))
        .sort((a, b) => b.amount - a.amount);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** A single purchase this big is a one-off (a trip, a laptop), not a monthly habit. */
export const ONE_OFF = 1500;
const roundUp50 = (v: number) => Math.max(100, Math.ceil(v / 50) * 50);

/**
 * Budget lines for this month. A budget set in the app wins; otherwise the line
 * gets a proposal: the average of the previous months. One-off big purchases are
 * left out of the history beforehand (see ONE_OFF), so a trip doesn't inflate it.
 */
export function budgetLines(current: CatSpend[], history: CatSpend[][], set: BudgetRow[]): BudgetLine[] {
    const setMap = new Map(set.map((b) => [b.category, num(b.budget_limit)]));
    const cats = new Set<string>([...current.map((c) => c.category), ...setMap.keys()]);
    history.forEach((h) => h.forEach((c) => cats.add(c.category)));
    const lines: BudgetLine[] = [];
    cats.forEach((cat) => {
        const spent = current.find((c) => c.category === cat)?.amount || 0;
        if (setMap.has(cat)) {
            lines.push({ category: cat, spent, limit: setMap.get(cat)!, proposed: false });
            return;
        }
        if (cat === "Uncategorized") return;
        const past = history.map((h) => h.find((c) => c.category === cat)?.amount || 0);
        const avg = mean(past);
        if (avg < 40 && spent < 40) return;
        lines.push({ category: cat, spent, limit: roundUp50(Math.max(avg, spent > 0 && avg < 40 ? spent : 0)), proposed: true });
    });
    return lines.sort((a, b) => b.limit - a.limit);
}

/** Money events from today on: projection events plus monthly recurring card charges. */
export function upcomingEvents(events: MoneyEvent[], recurring: RecurringRow[], today: Date, days: number): Upcoming[] {
    const t = day0(today);
    const end = new Date(t.getFullYear(), t.getMonth(), t.getDate() + days);
    const out: Upcoming[] = [];
    const seen = new Set<string>();
    events.forEach((e) => {
        if (e.date <= t || e.date > end) return;
        const kind = e.amount > 0 ? "income" : e.kind === "card" ? "card" : "fixed";
        out.push({ date: e.date, name: e.name, amount: e.amount, kind });
        seen.add(normName(e.name) + "|" + e.date.getTime());
    });
    recurring.forEach((r) => {
        if (!r.next_payment_date) return;
        const d = parseLocalDate(String(r.next_payment_date));
        if (d <= t || d > end) return;
        if (seen.has(normName(r.name) + "|" + d.getTime())) return;
        out.push({ date: d, name: r.name, amount: -Math.abs(num(r.monthly_amount ?? r.price)), kind: "fixed" });
    });
    return out.sort((a, b) => a.date.getTime() - b.date.getTime() || b.amount - a.amount);
}

export interface FlowNode {
    key: string;
    label: string;
    value: number;
    tone: "fixed" | "cat" | "over" | "expected" | "left" | "short";
    note?: string;
}

/** Destinations of this month's money: fixed, each category, still expected, and what's left. */
export function flowSplit(cf: Cashflow, cats: CatSpend[], lines: BudgetLine[], maxCats = 5): { sources: FlowNode[]; dests: FlowNode[] } {
    const sources: FlowNode[] = [{ key: "got", label: "נכנס", value: cf.incomeReceived, tone: "left" }];
    const exp = cf.incomeTotal - cf.incomeReceived;
    if (exp > 0.5) sources.push({ key: "exp", label: "עוד צפוי", value: exp, tone: "expected" });
    const top = cats.slice(0, maxCats);
    const topSum = top.reduce((s, c) => s + c.amount, 0);
    const rest = Math.max(0, cf.variableSpent - topSum);
    const over = new Set(lines.filter((l) => l.spent > l.limit).map((l) => l.category));
    const fixedTop = [...cf.fixed].sort((a, b) => b.amount - a.amount).slice(0, 2).map((f) => `${shortName(f.name)} ${Math.round(f.amount)}`);
    const dests: FlowNode[] = [{ key: "fixed", label: "קבועים", value: cf.fixedTotal, tone: "fixed", note: fixedTop.join(" · ") }];
    top.forEach((c) => dests.push({ key: "c:" + c.category, label: catLabel(c.category), value: c.amount, tone: over.has(c.category) ? "over" : "cat" }));
    if (rest > 1) dests.push({ key: "rest", label: "כל השאר", value: rest, tone: "cat" });
    if (cf.variableForecast > 1) dests.push({ key: "fore", label: "צפוי עד סוף החודש", value: cf.variableForecast, tone: "expected", note: "לפי הקצב שלך" });
    if (cf.endOfMonth > 1) dests.push({ key: "left", label: "נשאר בסוף", value: cf.endOfMonth, tone: "left" });
    const dSum = dests.reduce((s, d) => s + d.value, 0);
    const sSum = sources.reduce((s, d) => s + d.value, 0);
    if (dSum > sSum + 1) sources.push({ key: "short", label: "מהיתרה", value: dSum - sSum, tone: "short" });
    return { sources, dests };
}

export const shortName = (s: string) =>
    s.replace(/\s*-\s*הו"?ק$/, "").replace(/\s+חיוב$/, "").replace(/\s*\*\s*/g, " ").replace(/\s+SUB$/i, "").trim();

const ISSUERS: Array<{ vendor: string; words: string[]; label: string }> = [
    { vendor: "amex", words: ["אמריקן", "amex", "american express"], label: "אמריקן אקספרס" },
    { vendor: "isracard", words: ["ישראכרט"], label: "ישראכרט" },
    { vendor: "max", words: ["מקס", "max it", "לאומי קארד"], label: "מקס" },
    { vendor: "visaCal", words: ["כאל", "cal "], label: "כאל" },
];

/** The attention list: budgets that went over, open anomalies, cards that aren't connected, money without a category, stale sync. */
export function buildAlerts(input: {
    lines: BudgetLine[];
    anomalies: Anomaly[];
    bills: Array<{ name: string; amount: number }>;
    accounts: AccountRow[];
    uncategorized: CatSpend | undefined;
    syncedAt: string | null;
    today: Date;
}): Alert[] {
    const out: Alert[] = [];
    input.lines
        .filter((l) => l.spent > l.limit)
        .forEach((l) =>
            out.push({
                key: "over:" + l.category,
                level: "warn",
                tag: "חריגה",
                title: `${catLabel(l.category)}: ${Math.round(l.spent).toLocaleString("en-US")} מתוך ${Math.round(l.limit).toLocaleString("en-US")}`,
                body: l.proposed ? "מעל התקציב שהצעתי לפי החודשים הקודמים." : "מעל התקציב שהגדרת לחודש הזה.",
                action: { label: "לראות תקציב", view: "plan" },
            }),
        );
    input.anomalies.forEach((a) => {
        const p = (a.payload || {}) as Record<string, unknown>;
        const name = String(p.merchant || p.name || p.description || p.category || "").trim() || anomalyName(a.title || "");
        const amount = num(p.amount ?? p.new_amount ?? p.monthly_amount);
        const salary = /משכורת|salary/i.test(name + " " + (a.title || ""));
        let title = a.title || "";
        let body = a.body || "";
        let tag = "חריגה";
        if (a.type === "new_recurring") {
            tag = salary ? "זיהוי שגוי" : "חיוב קבוע חדש";
            title = salary ? `${name} סומנה כמנוי חדש` : `חיוב קבוע חדש: ${name}`;
            body = salary ? "זו נראית כמו הכנסה ולא כמו חיוב. אפשר לסמן אותה כרגילה במסך התובנות." : amount ? `${Math.abs(amount).toLocaleString("en-US")} ₪ בחודש, כמה פעמים ברצף.` : body;
        } else if (a.type === "price_hike") {
            tag = "עליית מחיר";
            title = `המחיר של ${name} עלה`;
        } else if (a.type === "category_spike") {
            tag = "קפיצה";
            title = `קפיצה בהוצאות על ${catLabel(name)}`;
        }
        out.push({ key: "an:" + a.id, level: a.severity === "high" && !salary ? "error" : "warn", tag, title, body, action: { label: "לטפל במסך התובנות", view: "insights" } });
    });
    const vendors = new Set(input.accounts.map((a) => a.vendor));
    ISSUERS.forEach((iss) => {
        if (vendors.has(iss.vendor)) return;
        const f = input.bills.find((x) => iss.words.some((w) => x.name.toLowerCase().includes(w)));
        if (!f) return;
        out.push({
            key: "blind:" + iss.vendor,
            level: "info",
            tag: "נקודה עיוורת",
            title: `${iss.label} לא מחובר`,
            body: `${Math.round(f.amount).toLocaleString("en-US")} ₪ יורדים מהבנק כל חודש בלי פירוט עסקאות.`,
            action: { label: "לחבר חשבון", view: "accounts" },
        });
    });
    if (input.uncategorized && input.uncategorized.amount > 20) {
        const first = input.uncategorized.top[0];
        out.push({
            key: "uncat",
            level: "info",
            tag: "לסווג",
            title: `${Math.round(input.uncategorized.amount).toLocaleString("en-US")} ₪ בלי קטגוריה`,
            body: (first ? `למשל ${first.name}. ` : "") + "בלי קטגוריה הוא לא נספר באף תקציב.",
            action: { label: "לבחור קטגוריה", view: "dashboard" },
        });
    }
    if (input.syncedAt) {
        const hours = (input.today.getTime() - new Date(input.syncedAt).getTime()) / 36e5;
        if (hours > 36)
            out.push({ key: "sync", level: "warn", tag: "סנכרון", title: "הנתונים לא עודכנו יותר מיום וחצי", body: "כדאי לבדוק את הסנכרון של החשבונות.", action: { label: "לפתוח סנכרון", view: "sync" } });
    }
    return out;
}

const anomalyName = (title: string) => {
    const m = /:\s*(.+?)\s*(\(|$)/.exec(title);
    return m ? m[1] : title;
};
