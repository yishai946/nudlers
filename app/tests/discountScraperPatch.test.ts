import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { createRequire } from 'module';

// Guards the local patch in patches/israeli-bank-scrapers+<version>.patch
// (upstream fix: eshaham/israeli-bank-scrapers#1194, not merged yet).
// Discount's old transactions endpoint answers every request with
// "אין אפשרות לבצע את הפעולה..." (T101010) since the retail3 site; the new
// endpoint is /lastTransactions/transactions/<account>/ByDate and needs ToDate.
// If israeli-bank-scrapers is upgraded and the patch no longer applies, this fails.
const require = createRequire(import.meta.url);
const discountPath = require.resolve('israeli-bank-scrapers/lib/scrapers/discount.js');
const source = readFileSync(discountPath, 'utf8');

describe('israeli-bank-scrapers Discount transactions endpoint patch', () => {
    it('uses the ByDate transactions endpoint', () => {
        expect(source).toContain('/lastTransactions/transactions/${accountNumber}/ByDate?');
    });

    it('sends both FromDate and ToDate', () => {
        expect(source).toMatch(/ByDate\?FromDate=\$\{startDateStr\}&ToDate=\$\{endDateStr\}/);
        expect(source).toContain('const endDateStr =');
    });

    it('no longer calls the old /Date endpoint', () => {
        expect(source).not.toContain('/lastTransactions/${accountNumber}/Date?');
    });
});
