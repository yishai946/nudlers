import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../pages/api/db', () => ({
    getDB: vi.fn()
}));

vi.mock('../utils/logger.js', () => ({
    default: { info: vi.fn(), error: vi.fn(), warn: vi.fn() }
}));

import { getDB } from '../pages/api/db';
import handler from '../pages/api/transaction-links/index';
import { parseTxId, linkTotals } from '../utils/transactionLinks';

const member = (identifier: string, vendor: string, price: number) => ({
    identifier, vendor, price, date: '2026-12-01', name: identifier, category: null, notes: null, transaction_type: 'bank', vendor_nickname: null,
});

describe('transactionLinks helpers', () => {
    it('parses identifier|vendor, using the last bar so identifiers may contain one', () => {
        expect(parseTxId('abc|visaCal')).toEqual({ identifier: 'abc', vendor: 'visaCal' });
        expect(parseTxId('a|b|discount')).toEqual({ identifier: 'a|b', vendor: 'discount' });
    });

    it('rejects malformed ids', () => {
        for (const bad of [undefined, null, 42, '', 'abc', '|discount', 'abc|', 'x'.repeat(51) + '|max']) {
            expect(parseTxId(bad as any)).toBeNull();
        }
    });

    it('totals an expense paid back by several transfers', () => {
        // paid 300 for dinner, two friends sent 100 and 120
        expect(linkTotals([{ price: -300 }, { price: 100 }, { price: '120' }])).toEqual({ out: 300, in: 220, net: -80 });
    });

    it('rounds to agorot and ignores bad prices', () => {
        expect(linkTotals([{ price: -10.105 }, { price: 3.3 }, { price: 'x' }, {}])).toEqual({ out: 10.11, in: 3.3, net: -6.81 });
        expect(linkTotals([])).toEqual({ out: 0, in: 0, net: 0 });
    });
});

describe('Transaction links API', () => {
    let mockClient: { query: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
    let mockRes: { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn>; setHeader: ReturnType<typeof vi.fn> };
    const sqlCalls = () => mockClient.query.mock.calls.map((c: any[]) => String(c[0]).replace(/\s+/g, ' ').trim());

    beforeEach(() => {
        vi.clearAllMocks();
        mockClient = { query: vi.fn(), release: vi.fn() };
        (getDB as any).mockResolvedValue(mockClient);
        mockRes = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('rejects other methods and always releases the client', async () => {
        await handler({ method: 'PUT', body: {} } as any, mockRes as any);
        expect(mockRes.status).toHaveBeenCalledWith(405);
        await handler({ method: 'GET', query: { id: 'a|discount' } } as any, mockRes as any).catch(() => { });
        expect(mockClient.release).toHaveBeenCalled();
    });

    describe('GET', () => {
        it('requires a valid id', async () => {
            await handler({ method: 'GET', query: { id: 'nobar' } } as any, mockRes as any);
            expect(mockRes.status).toHaveBeenCalledWith(400);
        });

        it('returns null when the transaction is not linked', async () => {
            mockClient.query.mockResolvedValueOnce({ rows: [] });
            await handler({ method: 'GET', query: { id: 'a|discount' } } as any, mockRes as any);
            expect(mockRes.json).toHaveBeenCalledWith({ group: null });
        });

        it('returns the group with members and totals', async () => {
            mockClient.query
                .mockResolvedValueOnce({ rows: [{ group_id: 7 }] })
                .mockResolvedValueOnce({ rows: [member('dinner', 'max', -300), member('t1', 'discount', 100), member('t2', 'discount', 120)] });
            await handler({ method: 'GET', query: { id: 'dinner|max' } } as any, mockRes as any);
            const out = mockRes.json.mock.calls[0][0];
            expect(out.group.id).toBe(7);
            expect(out.group.members).toHaveLength(3);
            expect(out.group.totals).toEqual({ out: 300, in: 220, net: -80 });
            expect(mockClient.query.mock.calls[1][1]).toEqual([7]);
        });

        it('treats a group whose partners were deleted as not linked', async () => {
            mockClient.query
                .mockResolvedValueOnce({ rows: [{ group_id: 7 }] })
                .mockResolvedValueOnce({ rows: [member('dinner', 'max', -300)] });
            await handler({ method: 'GET', query: { id: 'dinner|max' } } as any, mockRes as any);
            expect(mockRes.json).toHaveBeenCalledWith({ group: null });
        });
    });

    describe('POST', () => {
        it('needs at least two different transactions', async () => {
            for (const body of [{}, { ids: 'a|max' }, { ids: ['a|max'] }, { ids: ['a|max', 'a|max'] }, { ids: ['a|max', 'bad'] }]) {
                mockRes.status.mockClear();
                await handler({ method: 'POST', body } as any, mockRes as any);
                expect(mockRes.status).toHaveBeenCalledWith(400);
            }
            expect(mockClient.query).not.toHaveBeenCalled();
        });

        it('returns 404 and rolls back when a transaction does not exist', async () => {
            mockClient.query
                .mockResolvedValueOnce({}) // BEGIN
                .mockResolvedValueOnce({ rows: [{ identifier: 'a', vendor: 'max', group_id: null }] }) // only one found
                .mockResolvedValueOnce({}); // ROLLBACK
            await handler({ method: 'POST', body: { ids: ['a|max', 'b|discount'] } } as any, mockRes as any);
            expect(mockRes.status).toHaveBeenCalledWith(404);
            expect(sqlCalls()).toContain('ROLLBACK');
            expect(sqlCalls()).not.toContain('COMMIT');
        });

        it('creates a new group when none of them is linked yet', async () => {
            mockClient.query
                .mockResolvedValueOnce({}) // BEGIN
                .mockResolvedValueOnce({ rows: [{ identifier: 'a', vendor: 'max', group_id: null }, { identifier: 'b', vendor: 'discount', group_id: null }] })
                .mockResolvedValueOnce({ rows: [{ id: 12 }] }) // insert group
                .mockResolvedValueOnce({ rows: [{ n: 2 }] }) // size check
                .mockResolvedValueOnce({}) // insert links
                .mockResolvedValueOnce({}) // COMMIT
                .mockResolvedValueOnce({ rows: [member('a', 'max', -200), member('b', 'discount', 150)] }); // load
            await handler({ method: 'POST', body: { ids: ['a|max', 'b|discount'] } } as any, mockRes as any);
            const calls = sqlCalls();
            expect(calls.some((c) => c.startsWith('INSERT INTO transaction_link_groups'))).toBe(true);
            const insertLinks = mockClient.query.mock.calls.find((c: any[]) => String(c[0]).includes('INSERT INTO transaction_links'));
            expect(insertLinks![1]).toEqual([12, ['a', 'b'], ['max', 'discount']]);
            expect(calls).toContain('COMMIT');
            expect(mockRes.json.mock.calls[0][0].group.totals).toEqual({ out: 200, in: 150, net: -50 });
        });

        it('adds another transfer to an existing group (several transfers for one expense)', async () => {
            mockClient.query
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [{ identifier: 'dinner', vendor: 'max', group_id: 5 }, { identifier: 't3', vendor: 'discount', group_id: null }] })
                .mockResolvedValueOnce({ rows: [{ n: 4 }] })
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [] });
            await handler({ method: 'POST', body: { ids: ['dinner|max', 't3|discount'] } } as any, mockRes as any);
            const calls = sqlCalls();
            expect(calls.some((c) => c.startsWith('INSERT INTO transaction_link_groups'))).toBe(false);
            const insertLinks = mockClient.query.mock.calls.find((c: any[]) => String(c[0]).includes('INSERT INTO transaction_links'));
            expect(insertLinks![1][0]).toBe(5);
        });

        it('merges two existing groups into the lower id', async () => {
            mockClient.query
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [{ identifier: 'a', vendor: 'max', group_id: 9 }, { identifier: 'b', vendor: 'discount', group_id: 4 }] })
                .mockResolvedValueOnce({}) // move members
                .mockResolvedValueOnce({}) // delete merged group
                .mockResolvedValueOnce({ rows: [{ n: 5 }] })
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [] });
            await handler({ method: 'POST', body: { ids: ['a|max', 'b|discount'] } } as any, mockRes as any);
            const move = mockClient.query.mock.calls.find((c: any[]) => String(c[0]).startsWith('UPDATE transaction_links'));
            expect(move![1]).toEqual([4, [9]]);
            const drop = mockClient.query.mock.calls.find((c: any[]) => String(c[0]).startsWith('DELETE FROM transaction_link_groups'));
            expect(drop![1]).toEqual([[9]]);
        });

        it('refuses to grow a group past 50 and rolls back', async () => {
            mockClient.query
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [{ identifier: 'a', vendor: 'max', group_id: 3 }, { identifier: 'b', vendor: 'discount', group_id: null }] })
                .mockResolvedValueOnce({ rows: [{ n: 51 }] })
                .mockResolvedValueOnce({});
            await handler({ method: 'POST', body: { ids: ['a|max', 'b|discount'] } } as any, mockRes as any);
            expect(mockRes.status).toHaveBeenCalledWith(400);
            expect(sqlCalls()).toContain('ROLLBACK');
        });

        it('rolls back and answers 500 when the database fails mid-way', async () => {
            mockClient.query
                .mockResolvedValueOnce({})
                .mockRejectedValueOnce(new Error('boom'))
                .mockResolvedValueOnce({});
            await handler({ method: 'POST', body: { ids: ['a|max', 'b|discount'] } } as any, mockRes as any);
            expect(mockRes.status).toHaveBeenCalledWith(500);
            expect(sqlCalls()).toContain('ROLLBACK');
            expect(mockClient.release).toHaveBeenCalled();
        });
    });

    describe('DELETE', () => {
        it('requires a valid id', async () => {
            await handler({ method: 'DELETE', body: { id: 'x' } } as any, mockRes as any);
            expect(mockRes.status).toHaveBeenCalledWith(400);
        });

        it('removes the transaction and prunes a group left with one member', async () => {
            mockClient.query
                .mockResolvedValueOnce({})
                .mockResolvedValueOnce({ rows: [{ group_id: 8 }] })
                .mockResolvedValueOnce({}) // prune
                .mockResolvedValueOnce({});
            await handler({ method: 'DELETE', body: { id: 't1|discount' } } as any, mockRes as any);
            const prune = mockClient.query.mock.calls.find((c: any[]) => String(c[0]).includes('DELETE FROM transaction_link_groups'));
            expect(prune![1]).toEqual([[8]]);
            expect(String(prune![0])).toContain('< 2');
            expect(mockRes.json).toHaveBeenCalledWith({ removed: true });
        });

        it('says removed: false for a transaction that was not linked', async () => {
            mockClient.query.mockResolvedValueOnce({}).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({});
            await handler({ method: 'DELETE', body: { id: 't1|discount' } } as any, mockRes as any);
            expect(mockRes.json).toHaveBeenCalledWith({ removed: false });
            expect(sqlCalls().some((c) => c.includes('DELETE FROM transaction_link_groups'))).toBe(false);
        });
    });
});
