import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { createRequire } from 'module';

// Since 2026-12-07 max.co.il shows a Radware/hCaptcha anti-bot page to automated
// browsers before the login form, so the old interactive login timed out waiting
// for `.personal-area > a.go-to-personal-area` (eshaham/israeli-bank-scrapers#1238).
// israeli-bank-scrapers >= 6.13.2 logs in through Max's web API instead (#1241).
// This guards against going back to a version with the interactive login.
const require = createRequire(import.meta.url);
const maxPath = require.resolve('israeli-bank-scrapers/lib/scrapers/max.js');
const source = readFileSync(maxPath, 'utf8');

describe('israeli-bank-scrapers Max login', () => {
    it('logs in through the web API client context', () => {
        expect(source).toContain('/api/registered/clientcontext');
    });

    it('no longer waits for the interactive login link', () => {
        expect(source).not.toContain("'.personal-area > a.go-to-personal-area'");
    });
});
