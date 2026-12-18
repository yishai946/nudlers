import { describe, expect, it } from "vitest";
import { budgetLines, buildAlerts, isCardBill, spendByCategory, upcomingEvents } from "../utils/money";

describe("isCardBill", () => {
    it("matches card bills paid from the bank", () => {
        expect(isCardBill("אמריקן אקס חיוב")).toBe(true);
        expect(isCardBill("ישראכרט")).toBe(true);
        expect(isCardBill("עוגן הקרן חיוב")).toBe(false);
    });
});

describe("spendByCategory", () => {
    it("leaves out fixed charges and income", () => {
        const cats = spendByCategory(
            [
                { description: "Zara.com", category: "אופנה", amount: -240.02, transaction_count: 1 },
                { description: "ANTHROPIC* CLAUDE SUB", category: "תקשורת ומחשבים", amount: -59, transaction_count: 1 },
                { description: "APPLE COM BILL", category: "תקשורת ומחשבים", amount: -11.9, transaction_count: 1 },
                { description: "משכורת", category: "Income", amount: 2000, transaction_count: 1 },
            ],
            ["ANTHROPIC* CLAUDE SUB"],
        );
        expect(cats.map((c) => c.category)).toEqual(["אופנה", "תקשורת ומחשבים"]);
        expect(cats[1].amount).toBeCloseTo(11.9);
    });
});

describe("budgetLines", () => {
    it("uses a set budget and otherwise proposes the median of past months", () => {
        const cur = [{ category: "מסעדות", amount: 166, count: 3, top: [] }, { category: "אופנה", amount: 320, count: 1, top: [] }];
        const hist = [
            [{ category: "מסעדות", amount: 836, count: 1, top: [] }],
            [{ category: "מסעדות", amount: 370, count: 1, top: [] }, { category: "אופנה", amount: 10, count: 1, top: [] }],
            [{ category: "מסעדות", amount: 574, count: 1, top: [] }, { category: "אופנה", amount: 250, count: 1, top: [] }],
        ];
        const lines = budgetLines(cur, hist, [{ category: "אופנה", budget_limit: 300 }]);
        const rest = lines.find((l) => l.category === "מסעדות")!;
        expect(rest).toMatchObject({ limit: 600, proposed: true });
        expect(lines.find((l) => l.category === "אופנה")).toMatchObject({ limit: 300, proposed: false, spent: 320 });
    });
});

describe("upcomingEvents", () => {
    it("merges projection events with recurring card charges, without duplicates", () => {
        const today = new Date(2026, 11, 18);
        const up = upcomingEvents(
            [{ date: new Date(2026, 11, 29), name: "המכללה משכורת", amount: 373.15, kind: "bank" }],
            [{ name: "פרופיט עפולה", monthly_amount: 99, frequency: "monthly", next_payment_date: "2026-12-19" }],
            today,
            30,
        );
        expect(up.map((u) => [u.name, u.kind])).toEqual([["פרופיט עפולה", "fixed"], ["המכללה משכורת", "income"]]);
    });
});

describe("buildAlerts", () => {
    it("flags budgets that went over and a salary that was marked as a subscription", () => {
        const alerts = buildAlerts({
            lines: [{ category: "אופנה", spent: 320, limit: 250, proposed: true }],
            anomalies: [{ id: 1, type: "new_recurring", severity: "high", title: "New subscription: בנתיבי אוד משכורת (₪2079.33/mo)", payload: {} }],
            bills: [],
            accounts: [],
            uncategorized: undefined,
            syncedAt: new Date(2026, 11, 18, 3).toISOString(),
            today: new Date(2026, 11, 18, 12),
        });
        expect(alerts.map((a) => a.tag)).toEqual(["חריגה", "זיהוי שגוי"]);
    });
});
