import { describe, it, expect } from 'vitest';
import {
    isCardSettlement,
    isInternalTransfer,
    isCardSettlementSql,
    flowTypeSql,
} from '../utils/flowClassification';
import { detectRecurringPayments } from '../utils/recurringDetection';
import { generateProjection } from '../utils/projectionUtils';

const bank = (name: string, price: number) => ({ name, price, transaction_type: 'bank' });

describe('flowClassification', () => {
    const connected = ['discount', 'isracard', 'visaCal', 'max'];

    it('treats debits from connected card companies as card settlements', () => {
        expect(isCardSettlement(bank('חיוב מ כ.א.ל', -706.83), connected)).toBe(true);
        expect(isCardSettlement(bank('ישראכרט חיוב', -90.4), connected)).toBe(true);
        expect(isCardSettlement(bank('חיוב מ מקס איט פי', -435), connected)).toBe(true);
        expect(isCardSettlement(bank('חיוב לכרטיס ויזה 1542', -169), connected)).toBe(true);
        expect(isCardSettlement(bank('חיוב מ דיינרס קלו', -2915.13), connected)).toBe(true);
    });

    it('keeps the bill of a card company that is not connected as spending', () => {
        expect(isCardSettlement(bank('אמריקן אקס חיוב', -666.66), connected)).toBe(false);
        expect(isCardSettlement(bank('אמריקן אקס חיוב', -666.66), [...connected, 'amex'])).toBe(true);
    });

    it('ignores card-side rows, credits and ordinary bank rows', () => {
        expect(isCardSettlement({ name: 'ישראכרט חיוב', price: -90, transaction_type: 'credit_card' }, connected)).toBe(false);
        expect(isCardSettlement(bank('ישראכרט זיכוי', 90), connected)).toBe(false);
        expect(isCardSettlement(bank('בנתיבי אוד משכורת', 2788), connected)).toBe(false);
        expect(isCardSettlement(bank('דמי כרטיס', -19.9), connected)).toBe(false);
    });

    it('detects transfers between own accounts', () => {
        expect(isInternalTransfer(bank('העברה מישי ביטון חשבון 10-998 לחשבון אחר שלי', -2114.96))).toBe(true);
        expect(isInternalTransfer(bank('העברה ב BIT בנה"פ', -20))).toBe(false);
        // wording only a rule knows (the user's own name) is tagged by category
        expect(isInternalTransfer({ ...bank('העברה לחשבון בבנק אחר', -500), category: 'העברה בין חשבונות' })).toBe(true);
    });

    it('builds SQL that checks connected vendors and the bank flag', () => {
        const sql = isCardSettlementSql('t');
        expect(sql).toContain("COALESCE(t.transaction_type, '') = 'bank'");
        expect(sql).toContain('COALESCE(t.price, 0) < 0');
        expect(sql).toContain("fc_vc.vendor IN ('isracard')");
        expect(flowTypeSql('t')).toContain("'card_settlement'");
        expect(flowTypeSql('t')).toContain("'bank_income'");
    });

    it('never compares a nullable column bare, so NULL categories are not dropped', () => {
        // In SQL, NULL = 'x' and NULL IN (...) are NULL, not false; NOT (NULL) stays
        // NULL and the row silently leaves every SUM(CASE WHEN ...). Bank rows from
        // the scrapers usually have no category, so every column must be wrapped.
        const sql = [isCardSettlementSql('t'), flowTypeSql('t')].join(' ');
        for (const col of ['category', 'transaction_type', 'name', 'price']) {
            const bare = sql.match(new RegExp(`(?<!COALESCE\\()t\\.${col}\\b`, 'g')) || [];
            expect(bare).toHaveLength(0);
        }
    });
});

describe('recurring detection with split payments', () => {
    it('finds a monthly salary that sometimes arrives in two parts', () => {
        const rows = [
            ['2026-10-07', 1982], ['2026-11-08', 1436], ['2026-12-08', 2788], ['2026-12-12', 32],
        ].map(([date, price]) => ({
            date: date as string, price: price as number, name: 'Salary', account_number: '1', category: null,
        }));
        const found = detectRecurringPayments(rows);
        expect(found).toHaveLength(1);
        expect(found[0].frequency).toBe('monthly');
        expect(Math.round(found[0].price)).toBe(Math.round((1982 + 1436 + 2788 + 32) / 3));
    });
});

describe('projection with a single bank account', () => {
    it('charges unlinked cards and unmatched bank rows to the only account', () => {
        const start = new Date(2026, 11, 16);
        const projection = generateProjection(
            [{ account_number: 'A', balance: 1000, credential_id: 1 }],
            [{ name: 'Salary', price: 500, next_payment_date: new Date(2026, 11, 20), account_number: 'other-format' }],
            [],
            [{ normalizedDate: new Date(2027, 0, 2), price: -300, vendor: 'max', last4: '9725', card_name: 'max', linked_bank_account_id: null }],
            30,
            start
        );
        expect(projection[projection.length - 1].totalBalance).toBe(1200);
    });
});
