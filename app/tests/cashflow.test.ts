import { describe, it, expect } from "vitest";
import { buildCashflow, fixedItems, projectionEvents, sumTotals, spendingCategories, variableInRange, parseLocalDate } from "../utils/cashflow";

const today = new Date(2026, 11, 17);

const projection = [
    { date: "2026-12-17", totalBalance: 5299.38 },
    { date: "2026-12-20", totalBalance: 5325.88, bankRecurring: [{ name: "BIT withdrawal", amount: 26.5 }] },
    { date: "2026-12-29", totalBalance: 5699.03, bankRecurring: [{ name: "College salary", amount: 373.15 }] },
    {
        date: "2027-01-01", totalBalance: 4868.04,
        bankRecurring: [{ name: "Amex bill", amount: -666.67 }],
        ccPayments: [{ displayName: "Isracard ..0898", amount: -148.92 }, { displayName: "Isracard ..4607", amount: -15.4 }],
    },
    { date: "2027-01-09", totalBalance: 5645.39, bankRecurring: [{ name: "Fund", amount: -488 }] },
];

const recurring = [
    { name: "Fund", monthly_amount: -488, frequency: "monthly", next_payment_date: "2027-01-09" },
    { name: "Gym", monthly_amount: -99, frequency: "monthly", next_payment_date: "2026-12-19" },
    { name: "Claude", monthly_amount: -59, frequency: "monthly", next_payment_date: "2027-01-02" },
    { name: "Card fee", monthly_amount: -19.9, frequency: "monthly", next_payment_date: "2027-01-06" },
    { name: "Card fee", monthly_amount: -19.39, frequency: "monthly", next_payment_date: "2026-12-29" },
    { name: "Broker", monthly_amount: -1071.38, frequency: "bi-monthly", next_payment_date: "2027-01-21" },
];

describe("cashflow", () => {
    it("parses dates as local days", () => {
        expect(parseLocalDate("2027-01-09").getDate()).toBe(9);
        expect(parseLocalDate("2026-12-29T22:00:00.000Z").getMonth()).toBe(11);
    });

    it("sums summary rows given as strings", () => {
        expect(sumTotals([{ card_expenses: "974.14", bank_income: "2888", bank_expenses: "1154.66" }])).toEqual({ card: 974.14, income: 2888, bank: 1154.66 });
    });

    it("marks fixed charges as gone out or expected, keeping same-name charges apart", () => {
        const f = fixedItems(recurring, projectionEvents(projection), today);
        const byName = (name: string) => f.filter((x) => x.name === name);
        expect(byName("Card fee")).toHaveLength(2);
        expect(byName("Gym")[0]).toMatchObject({ expected: true, amount: 99 });
        expect(byName("Fund")[0]).toMatchObject({ expected: false });
        expect(byName("Fund")[0].date.getDate()).toBe(9);
        expect(byName("Amex bill")[0]).toMatchObject({ expected: false, amount: 666.67 });
        expect(f.some((x) => x.name === "Broker")).toBe(false);
        expect(f.some((x) => x.name.startsWith("Isracard"))).toBe(false);
    });

    it("forecasts the end of the month from the pace so far", () => {
        const c = buildCashflow({ today, monthToDate: { card: 974.14, income: 2888, bank: 1154.66 }, recurring, projection });
        expect(c.incomeTotal).toBeCloseTo(3287.65, 2);
        expect(c.fixedTotal).toBeCloseTo(1351.96, 2);
        expect(c.variableSpent).toBeCloseTo(974.14 + 1154.66 - (666.67 + 488 + 59 + 19.9), 2);
        expect(c.endOfMonth).toBeCloseTo(c.left - (c.variableSpent / 17) * 14, 6);
        expect(c.perDayBudget).toBeCloseTo(c.left / 14, 6);
    });

    it("counts variable spending in a week without fixed charges dated in it", () => {
        const f = fixedItems(recurring, projectionEvents(projection), today);
        expect(variableInRange({ card: 95.5, income: 0, bank: 0 }, f, new Date(2026, 11, 13), today)).toBeCloseTo(95.5, 2);
    });

    it("keeps only spending categories, largest first", () => {
        const c = spendingCategories([{ category: "Income", total: "2888", count: 2 }, { category: "Food", total: "-249.6", count: "5" }, { category: "Fashion", total: "-240.02", count: 1 }]);
        expect(c.map((x) => x.name)).toEqual(["Food", "Fashion"]);
        expect(c[0]).toEqual({ name: "Food", amount: 249.6, count: 5 });
    });
});
