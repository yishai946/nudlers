import { useCallback, useEffect, useMemo, useState } from "react";
import {
    buildCashflow, day0, parseLocalDate, projectionEvents, sumTotals, variableInRange,
    type Cashflow, type ProjectionDay, type RecurringRow, type SummaryRow, type Totals,
} from "../../utils/cashflow";
import {
    ONE_OFF, budgetLines, buildAlerts, catLabel, flowSplit, isCardBill, spendByCategory, upcomingEvents,
    type AccountRow, type Alert, type Anomaly, type BudgetLine, type BudgetRow, type CatSpend, type DescRow, type FlowNode, type Upcoming,
} from "../../utils/money";

// One shared read of the report endpoints for all the money screens.
// Read-only: nothing here writes data. Cached for a few minutes so moving
// between tabs doesn't refetch.

interface Raw {
    mtd: Totals; wk: Totals; prev: Totals[]; prevLabels: Date[];
    desc: DescRow[]; prevDesc: DescRow[][];
    recurring: RecurringRow[]; projection: ProjectionDay[];
    budgets: BudgetRow[]; anomalies: Anomaly[]; accounts: AccountRow[];
    syncedAt: string | null;
}

export interface MoneyModel {
    today: Date;
    cf: Cashflow;
    balance: number;
    days: Date[];
    bal: number[];
    weekStart: Date;
    weekSpent: number;
    weekAllowance: number;
    weekLeft: number;
    cats: CatSpend[];
    lines: BudgetLine[];
    proposedBudgets: boolean;
    upcoming: Upcoming[];
    flow: { sources: FlowNode[]; dests: FlowNode[] };
    alerts: Alert[];
    history: Array<{ date: Date; net: number; forecast: boolean }>;
    accounts: AccountRow[];
    low: { date: Date; value: number } | null;
    high: { date: Date; value: number } | null;
    syncedAt: string | null;
}

const pad = (v: number) => String(v).padStart(2, "0");
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addD = (d: Date, k: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);

// no-store: the API sends max-age=30, and after a save the screens must show the change
async function getJson<T>(url: string): Promise<T> {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json() as Promise<T>;
}
const items = <T,>(x: { items?: T[] } | T[] | null | undefined): T[] => (Array.isArray(x) ? x : x?.items || []);

let cache: { at: number; key: string; data: Promise<Raw> } | null = null;

function fetchRaw(today: Date, force = false): Promise<Raw> {
    const key = iso(today);
    if (!force && cache && cache.key === key && Date.now() - cache.at < 5 * 60 * 1000) return cache.data;
    const Y = today.getFullYear(), M = today.getMonth();
    const sum = (a: Date, b: Date, extra = "") => `/api/reports/monthly-summary?startDate=${iso(a)}&endDate=${iso(b)}&limit=1000${extra}`;
    const monthStart = new Date(Y, M, 1), weekStart = addD(today, -today.getDay());
    const prevLabels = [1, 2, 3].map((k) => new Date(Y, M - k, 1));
    const prevEnd = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const opt = <T,>(p: Promise<T>, fb: T) => p.catch(() => fb);
    const data = (async (): Promise<Raw> => {
        const [mtd, wk, prev, desc, prevDesc, rec, proj, budgets, anomalies, accounts, status] = await Promise.all([
            getJson<{ items?: SummaryRow[] }>(sum(monthStart, today)),
            getJson<{ items?: SummaryRow[] }>(sum(weekStart, today)),
            Promise.all(prevLabels.map((d) => opt(getJson<{ items?: SummaryRow[] }>(sum(d, prevEnd(d))), null))),
            opt(getJson<{ items?: DescRow[] }>(sum(monthStart, today, "&groupBy=description&excludeBankTransactions=true")), null),
            Promise.all(prevLabels.map((d) => opt(getJson<{ items?: DescRow[] }>(sum(d, prevEnd(d), "&groupBy=description&excludeBankTransactions=true")), null))),
            getJson<{ recurring?: RecurringRow[] }>("/api/reports/recurring-payments?limit=500"),
            getJson<{ projection?: ProjectionDay[]; summary?: { startingBalance?: number } }>("/api/reports/projection"),
            opt(getJson<BudgetRow[]>("/api/budgets"), []),
            opt(getJson<{ anomalies?: Anomaly[] }>("/api/anomalies?status=open"), null),
            opt(getJson<AccountRow[]>("/api/accounts"), []),
            opt(getJson<{ latestScrape?: { created_at?: string } }>("/api/scrapers/status"), null),
        ]);
        return {
            mtd: sumTotals(items(mtd)), wk: sumTotals(items(wk)),
            prev: prev.map((p) => sumTotals(items(p))), prevLabels,
            desc: items(desc), prevDesc: prevDesc.map((p) => items(p)),
            recurring: rec?.recurring || [], projection: proj?.projection || [],
            budgets: Array.isArray(budgets) ? budgets : [],
            anomalies: anomalies?.anomalies || [],
            accounts: Array.isArray(accounts) ? accounts : [],
            syncedAt: status?.latestScrape?.created_at || null,
        };
    })();
    cache = { at: Date.now(), key, data };
    data.catch(() => { if (cache?.data === data) cache = null; });
    return data;
}

export function buildModel(raw: Raw, today: Date): MoneyModel | null {
    if (!raw.projection.length) return null;
    // Card bills paid from the bank are left out everywhere: the card's own purchases already show them.
    const bills: Array<{ name: string; amount: number }> = [];
    const seenBill = new Set<string>();
    const projection: ProjectionDay[] = raw.projection.map((d) => ({
        ...d,
        ccPayments: [],
        bankRecurring: (d.bankRecurring || []).filter((r) => {
            if (!isCardBill(r.name)) return true;
            if (!seenBill.has(r.name)) { seenBill.add(r.name); bills.push({ name: r.name, amount: Math.abs(Number(r.amount) || 0) }); }
            return false;
        }),
    }));
    const recurring = raw.recurring.filter((r) => !isCardBill(r.name));
    const cf = buildCashflow({ today, monthToDate: raw.mtd, recurring, projection });
    const days = raw.projection.map((d) => parseLocalDate(d.date));
    const bal = raw.projection.map((d) => Number(d.totalBalance) || 0);
    const weekStart = addD(today, -today.getDay());
    const weekSpent = variableInRange(raw.wk, cf.fixed, weekStart, today);
    const weekAllowance = Math.max(0, cf.perDayBudget * 7);
    const fixedNames = [...cf.fixed.map((f) => f.name), ...recurring.map((r) => r.name)];
    const cats = spendByCategory(raw.desc, fixedNames);
    const prevCats = raw.prevDesc.map((d) => spendByCategory(d.filter((r) => Math.abs(Number(r.amount) || 0) < ONE_OFF), fixedNames));
    const lines = budgetLines(cats, prevCats, raw.budgets);
    const events = projectionEvents(projection);
    const upcoming = upcomingEvents(events, recurring, today, 30);
    const flow = flowSplit(cf, cats, lines);
    const alerts = buildAlerts({
        lines, anomalies: raw.anomalies, bills, accounts: raw.accounts,
        uncategorized: cats.find((c) => c.category === "Uncategorized"), syncedAt: raw.syncedAt, today,
    });
    const net = (t: Totals) => t.income - t.bank - t.card;
    const history = [
        ...raw.prev.map((t, i) => ({ date: raw.prevLabels[i], net: net(t), forecast: false })).reverse(),
        { date: new Date(today.getFullYear(), today.getMonth(), 1), net: cf.endOfMonth, forecast: true },
    ];
    let low: MoneyModel["low"] = null, high: MoneyModel["high"] = null;
    bal.forEach((v, i) => {
        if (i === 0) return;
        if (!low || v < low.value) low = { date: days[i], value: v };
        if (!high || v > high.value) high = { date: days[i], value: v };
    });
    return {
        today, cf, balance: bal[0] ?? 0, days, bal, weekStart, weekSpent, weekAllowance,
        weekLeft: weekAllowance - weekSpent, cats, lines, proposedBudgets: lines.some((l) => l.proposed),
        upcoming, flow, alerts, history, accounts: raw.accounts, low, high, syncedAt: raw.syncedAt,
    };
}

export function useMoney() {
    const today = useMemo(() => day0(new Date()), []);
    const [raw, setRaw] = useState<Raw | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(async (force = false) => {
        try {
            setRaw(await fetchRaw(today, force));
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : "error");
        }
    }, [today]);
    useEffect(() => {
        const first = setTimeout(() => load(), 0);
        const id = setInterval(() => load(true), 15 * 60 * 1000);
        const onRefresh = () => load(true);
        window.addEventListener("dataRefresh", onRefresh);
        return () => { clearTimeout(first); clearInterval(id); window.removeEventListener("dataRefresh", onRefresh); };
    }, [load]);
    const model = useMemo(() => (raw ? buildModel(raw, today) : null), [raw, today]);
    return { model, error, loading: !raw && !error, reload: () => load(true) };
}

export { catLabel };
