import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMcpServer } from '../utils/mcp-setup';

const mockFetch = vi.fn();
global.fetch = mockFetch as any;
const json = (body: unknown) => ({ ok: true, json: async () => body, text: async () => '' });

// Call a registered tool's handler directly.
async function call(name: string, args: Record<string, unknown>) {
    const server: any = createMcpServer();
    const tool = server._registeredTools[name];
    const res = await tool.handler(args, {});
    return res.content[0].text as string;
}

describe('MCP write tools', () => {
    beforeEach(() => mockFetch.mockReset());

    it('update_transaction keeps an expense negative and sends only the changed fields', async () => {
        mockFetch
            .mockResolvedValueOnce(json({ identifier: 'a1', vendor: 'visaCal', name: 'Zara', price: -240, date: '2026-12-03' }))
            .mockResolvedValueOnce(json({ success: true }));
        const text = await call('update_transaction', { id: 'a1|visaCal', amount: 200, label: 'מתנה' });
        const [url, opts] = mockFetch.mock.calls[1];
        expect(url).toContain('/transactions/a1%7CvisaCal');
        expect(opts.method).toBe('PUT');
        expect(JSON.parse(opts.body)).toEqual({ notes: 'מתנה', price: -200 });
        expect(text).toContain('Updated "Zara"');
    });

    it('mark_one_time posts a non-recurring exclusion', async () => {
        mockFetch.mockResolvedValueOnce(json({ id: 1 }));
        await call('mark_one_time', { name: 'פרופיט עפולה- הו"ק' });
        const [url, opts] = mockFetch.mock.calls[0];
        expect(url).toContain('/reports/non-recurring-exclusions');
        expect(opts.method).toBe('POST');
        expect(JSON.parse(opts.body).name).toBe('פרופיט עפולה- הו"ק');
    });

    it('set_budget posts the category limit', async () => {
        mockFetch.mockResolvedValueOnce(json({}));
        await call('set_budget', { category: 'מסעדות', limit: 600 });
        expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ category: 'מסעדות', budget_limit: 600 });
    });
});
