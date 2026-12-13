import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { createRequire } from 'module';

// Guards the local patch in patches/israeli-bank-scrapers+<version>.patch
// (backport of eshaham/israeli-bank-scrapers#1184, not merged yet).
// With a wrong password Cal only routes its login iframe to an error page, so the
// scraper waited for a navigation that never came and the sync failed as a
// TIMEOUT, which Nudlers retries. With the patch it reports INVALID_PASSWORD,
// which is not retried, so a wrong password no longer costs three login attempts.
// If israeli-bank-scrapers is upgraded and the patch no longer applies, this fails.
const require = createRequire(import.meta.url);
const visaCalPath = require.resolve('israeli-bank-scrapers/lib/scrapers/visa-cal.js');
const source = readFileSync(visaCalPath, 'utf8');
const { isInvalidPasswordErrorUrl } = require(visaCalPath);

// The login iframe URL cal-online shows after rejecting the credentials (from PR #1184)
const errorUrl = (message: string) =>
    'https://digital-web.cal-online.co.il/calconnect/error;headers=%5Bobject%20Object%5D;status=400;statusText=OK;' +
    'url=https:%2F%2Fconnect.cal-online.co.il%2Fcol-rest%2Fcalconnect%2Fauthentication%2Flogin;ok=false;' +
    `name=HttpErrorResponse;message=Http%20failure%20response;error=${encodeURIComponent(message)}`;
const connectErrorUrl = (message: string) =>
    `https://connect.cal-online.co.il/error;status=400;ok=false;error=${encodeURIComponent(message)}`;

describe('israeli-bank-scrapers Cal invalid-password patch', () => {
    it('exports isInvalidPasswordErrorUrl', () => {
        expect(typeof isInvalidPasswordErrorUrl).toBe('function');
    });

    it('detects the invalid-password error route', () => {
        expect(isInvalidPasswordErrorUrl(errorUrl('שם המשתמש או הסיסמה שהוזנו שגויים'))).toBe(true);
    });

    it('detects the invalid-password error route after /regular-login', () => {
        expect(isInvalidPasswordErrorUrl(connectErrorUrl('שם המשתמש או הסיסמה שהוזנו שגויים'))).toBe(true);
        expect(isInvalidPasswordErrorUrl(connectErrorUrl('שגיאה כללית'))).toBe(false);
        expect(isInvalidPasswordErrorUrl('https://connect.cal-online.co.il/regular-login')).toBe(false);
    });

    it('ignores other errors and other routes', () => {
        expect(isInvalidPasswordErrorUrl(errorUrl('שגיאה כללית'))).toBe(false);
        expect(isInvalidPasswordErrorUrl('https://digital-web.cal-online.co.il/calconnect/index.html')).toBe(false);
        expect(isInvalidPasswordErrorUrl('https://digital-web.cal-online.co.il/dashboard')).toBe(false);
    });

    it('does not throw on a malformed escape', () => {
        expect(isInvalidPasswordErrorUrl('https://digital-web.cal-online.co.il/calconnect/error;error=%E0%A4%A')).toBe(false);
    });

    it('checks for a rejected password before rethrowing the navigation timeout', () => {
        const postAction = source.slice(source.indexOf('postAction:'), source.indexOf('userAgent: apiHeaders'));
        expect(postAction).toContain('await hasInvalidPasswordError(this.page).catch(() => false)');
        expect(postAction.indexOf('if (invalidPassword) return;')).toBeLessThan(postAction.indexOf('throw e;'));
    });
});
