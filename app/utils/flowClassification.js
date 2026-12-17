/**
 * Money-flow classification for bank rows.
 *
 * Bank rows are identified by transaction_type = 'bank' (set by the scraper for
 * bank vendors), not only by the 'Bank' category, which most users never assign.
 *
 * Two kinds of bank outflows are not spending and must be left out of expense
 * totals, or they double count:
 *  - card settlements: the monthly debit from a credit card company whose card
 *    transactions are already synced. Counting the bill too doubles them.
 *    A bill from a card company that is NOT connected stays a bank expense,
 *    since it is the only record of that spending.
 *  - internal transfers: money moved between the user's own accounts.
 *
 * Patterns match Israeli bank statement wording (Hebrew and English).
 */

// Bank-statement wording of each card company's debit, and the scraper vendors
// whose synced transactions it pays for.
export const CARD_SETTLEMENT_RULES = [
    { pattern: '(ישראכרט|isracard)', vendors: ['isracard'] },
    { pattern: '(אמריקן אקס|american express|amex)', vendors: ['amex'] },
    // Cal also issues and serves Diners Club cards in Israel
    { pattern: '(כ\\.א\\.ל|ויזה כאל|דיינרס|visa ?cal|diners)', vendors: ['visaCal'] },
    { pattern: '(מקס איט|לאומי קארד|max it|leumi card)', vendors: ['max'] },
    // "חיוב לכרטיס ויזה 1234": a bank-issued card, paid to whichever company is connected
    { pattern: '(חיוב לכרטיס|כרטיסי אשראי)', vendors: ['isracard', 'amex', 'visaCal', 'max'] },
];

// Category a user (or a categorization rule) can put on transfers between their
// own accounts, for wording the patterns below can't know (e.g. their own name).
export const INTERNAL_TRANSFER_CATEGORIES = ['העברה בין חשבונות', 'Internal Transfer'];

// Transfers between the user's own accounts
export const INTERNAL_TRANSFER_PATTERN =
    '(לחשבון אחר שלי|מחשבון אחר שלי|העברה בין חשבונות|העברה עצמית|between own accounts)';

const internalTransferRegex = new RegExp(INTERNAL_TRANSFER_PATTERN, 'i');

const sqlList = (items) => items.map((v) => `'${v}'`).join(', ');

/** SQL: true when the row is a bank row */
export function isBankRowSql(a = 't') {
    // COALESCE everywhere: a NULL category or type must read as "no", not as
    // NULL, or NOT (...) turns NULL too and the row drops out of every sum.
    return `(COALESCE(${a}.transaction_type, '') = 'bank' OR COALESCE(${a}.category, '') = 'Bank')`;
}

/** SQL: true when the row is a bank debit paying a connected card company's bill */
export function isCardSettlementSql(a = 't') {
    const rules = CARD_SETTLEMENT_RULES.map((r) =>
        `(COALESCE(${a}.name, '') ~* '${r.pattern}' AND EXISTS (SELECT 1 FROM vendor_credentials fc_vc WHERE fc_vc.vendor IN (${sqlList(r.vendors)})))`
    ).join(' OR ');
    return `(${isBankRowSql(a)} AND COALESCE(${a}.price, 0) < 0 AND (${rules}))`;
}

/** SQL: true when the row moves money between the user's own accounts */
export function isInternalTransferSql(a = 't') {
    return `(${isBankRowSql(a)} AND (COALESCE(${a}.name, '') ~* '${INTERNAL_TRANSFER_PATTERN}' OR COALESCE(${a}.category, '') IN (${sqlList(INTERNAL_TRANSFER_CATEGORIES)})))`;
}

/** SQL: true when the row is neither a card settlement nor an internal transfer */
export function isRealFlowSql(a = 't') {
    return `NOT (${isCardSettlementSql(a)} OR ${isInternalTransferSql(a)})`;
}

/**
 * SQL: the flow bucket of a row.
 * 'card_settlement' | 'internal_transfer' | 'bank_income' | 'bank_expense' | 'income' | 'card_expense'
 */
export function flowTypeSql(a = 't') {
    return `CASE
        WHEN ${isCardSettlementSql(a)} THEN 'card_settlement'
        WHEN ${isInternalTransferSql(a)} THEN 'internal_transfer'
        WHEN ${isBankRowSql(a)} AND COALESCE(${a}.price, 0) > 0 THEN 'bank_income'
        WHEN ${isBankRowSql(a)} THEN 'bank_expense'
        WHEN COALESCE(${a}.category, '') = 'Income' THEN 'income'
        ELSE 'card_expense'
    END`;
}

function isBankRow(t) {
    return t?.transaction_type === 'bank' || t?.category === 'Bank';
}

/**
 * JS twin of isCardSettlementSql.
 * @param {object} t - transaction row
 * @param {string[]} connectedVendors - vendors that have credentials
 */
export function isCardSettlement(t, connectedVendors = []) {
    if (!isBankRow(t) || Number(t.price) >= 0) return false;
    const name = t.name || '';
    return CARD_SETTLEMENT_RULES.some((r) =>
        new RegExp(r.pattern, 'i').test(name) && r.vendors.some((v) => connectedVendors.includes(v))
    );
}

/** JS twin of isInternalTransferSql */
export function isInternalTransfer(t) {
    return isBankRow(t) && (internalTransferRegex.test(t.name || '') || INTERNAL_TRANSFER_CATEGORIES.includes(t.category));
}
