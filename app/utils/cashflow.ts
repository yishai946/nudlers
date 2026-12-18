// Monthly cash-flow model for the home screen (RiseUp-style logic):
// income received + still expected, fixed charges already out or still due,
// variable spending so far, and a forecast for the end of the month.
// Pure functions only, so the numbers can be tested without the UI.

export interface SummaryRow {
    card_expenses?: number | string | null;
    bank_income?: number | string | null;
    bank_expenses?: number | string | null;
}

export interface Totals {
    card: number;
    income: number;
    bank: number;
}

export interface ProjectionDay {
    date: string; // YYYY-MM-DD
    totalBalance: number;
    bankRecurring?: Array<{ name: string; amount: number }>;
    ccPayments?: Array<{ displayName?: string; name?: string; amount: number }>;
}

export interface RecurringRow {
    name: string;
    monthly_amount?: number | string | null;
    price?: number | string | null;
    frequency?: string | null;
    next_payment_date?: string | null;
}

export interface CategoryRow {
    category?: string | null;
    total?: number | string | null;
    count?: number | string | null;
}

export interface MoneyEvent {
    date: Date;
    name: string;
    amount: number; // signed: income positive, charges negative
    kind: "bank" | "card";
}

export interface FixedItem {
    name: string;
    amount: number; // positive
    date: Date; // this month's date for the charge
    expected: boolean; // still due later this month
}

export interface Cashflow {
    month: number;
    year: number;
    dayOfMonth: number;
    daysInMonth: number;
    incomeReceived: number;
    incomeExpected: MoneyEvent[];
    incomeTotal: number;
    fixed: FixedItem[];
    fixedTotal: number;
    fixedWent: number;
    variableSpent: number;
    variableForecast: number;
    left: number; // money left for variable spending until month end
    perDayBudget: number;
    weeklyPace: number;
    endOfMonth: number;
}

const n = (v: unknown): number => {
    const x = typeof v === "number" ? v : parseFloat(String(v ?? ""));
    return Number.isFinite(x) ? x : 0;
};

export const day0 = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Local date from YYYY-MM-DD (or an ISO timestamp), never shifted by UTC. */
export function parseLocalDate(s: string): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    return day0(new Date(s));
}

export function sumTotals(rows: SummaryRow[] | null | undefined): Totals {
    return (rows || []).reduce<Totals>(
        (t, r) => ({ card: t.card + n(r.card_expenses), income: t.income + n(r.bank_income), bank: t.bank + n(r.bank_expenses) }),
        { card: 0, income: 0, bank: 0 },
    );
}

export function projectionEvents(days: ProjectionDay[]): MoneyEvent[] {
    const out: MoneyEvent[] = [];
    days.forEach((d) => {
        const date = parseLocalDate(d.date);
        (d.bankRecurring || []).forEach((r) => out.push({ date, name: r.name, amount: n(r.amount), kind: "bank" }));
        (d.ccPayments || []).forEach((c) => out.push({ date, name: c.displayName || c.name || "", amount: n(c.amount), kind: "card" }));
    });
    return out;
}

const key = (s: string) => s.replace(/\s+/g, "");

/**
 * Fixed monthly charges: detected monthly recurring payments plus recurring bank
 * debits from the projection (such as a card bill from a card that isn't connected).
 * A charge whose next date is later this month is still expected; otherwise it
 * already went out this month on the same day of the month.
 */
export function fixedItems(recurring: RecurringRow[], events: MoneyEvent[], today: Date): FixedItem[] {
    const t = day0(today);
    const Y = t.getFullYear(), M = t.getMonth();
    const daysIn = new Date(Y, M + 1, 0).getDate();
    const names = new Set<string>();
    const raw: Array<{ name: string; amount: number; next: Date }> = [];
    recurring
        .filter((r) => r.frequency === "monthly" && r.next_payment_date)
        .forEach((r) => {
            names.add(key(r.name));
            raw.push({ name: r.name, amount: Math.abs(n(r.monthly_amount ?? r.price)), next: parseLocalDate(String(r.next_payment_date)) });
        });
    events
        .filter((e) => e.kind === "bank" && e.amount < 0)
        .forEach((e) => {
            if (names.has(key(e.name))) return;
            names.add(key(e.name));
            raw.push({ name: e.name, amount: -e.amount, next: e.date });
        });
    return raw
        .map((f) => {
            const inMonth = f.next.getFullYear() === Y && f.next.getMonth() === M;
            const expected = inMonth && f.next > t;
            const date = expected ? f.next : new Date(Y, M, Math.min(f.next.getDate(), daysIn));
            return { name: f.name, amount: f.amount, date, expected };
        })
        .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function buildCashflow(input: {
    today: Date;
    monthToDate: Totals;
    recurring: RecurringRow[];
    projection: ProjectionDay[];
}): Cashflow {
    const t = day0(input.today);
    const Y = t.getFullYear(), M = t.getMonth(), D = t.getDate();
    const daysInMonth = new Date(Y, M + 1, 0).getDate();
    const events = projectionEvents(input.projection);
    const fixed = fixedItems(input.recurring, events, t);
    const fixedTotal = fixed.reduce((s, f) => s + f.amount, 0);
    const fixedWent = fixed.filter((f) => !f.expected).reduce((s, f) => s + f.amount, 0);
    const incomeExpected = events.filter((e) => e.kind === "bank" && e.amount > 0 && e.date > t && e.date.getMonth() === M && e.date.getFullYear() === Y);
    const incomeReceived = input.monthToDate.income;
    const incomeTotal = incomeReceived + incomeExpected.reduce((s, e) => s + e.amount, 0);
    const variableSpent = Math.max(0, input.monthToDate.card + input.monthToDate.bank - fixedWent);
    const left = incomeTotal - fixedTotal - variableSpent;
    const daysLeft = daysInMonth - D;
    const perDay = variableSpent / Math.max(D, 1);
    const variableForecast = perDay * daysLeft;
    return {
        month: M,
        year: Y,
        dayOfMonth: D,
        daysInMonth,
        incomeReceived,
        incomeExpected,
        incomeTotal,
        fixed,
        fixedTotal,
        fixedWent,
        variableSpent,
        variableForecast,
        left,
        perDayBudget: daysLeft > 0 ? left / daysLeft : 0,
        weeklyPace: perDay * 7,
        endOfMonth: left - variableForecast,
    };
}

/** Variable spending in a date range: everything spent minus fixed charges dated in it. */
export function variableInRange(totals: Totals, fixed: FixedItem[], from: Date, to: Date): number {
    const f = fixed.filter((x) => !x.expected && x.date >= day0(from) && x.date <= day0(to)).reduce((s, x) => s + x.amount, 0);
    return Math.max(0, totals.card + totals.bank - f);
}

const NON_SPEND = ["Bank", "Income"];
export function spendingCategories(rows: CategoryRow[]): Array<{ name: string; amount: number; count: number }> {
    return rows
        .filter((r) => n(r.total) < 0 && !NON_SPEND.includes(String(r.category)))
        .map((r) => ({ name: String(r.category || "Uncategorized"), amount: -n(r.total), count: n(r.count) }))
        .sort((a, b) => b.amount - a.amount);
}
