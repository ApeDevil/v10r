import { describe, expect, it } from 'vitest';
import type { McpCallLogInsert } from '#lib/server/db/schema/mcp/call-log.ts';
import { createPingFold, isFoldablePing } from './ping-fold';

function pingRow(over: Partial<McpCallLogInsert> = {}): McpCallLogInsert {
	return {
		surface: 'public',
		traffic: 'external',
		stage: 'protocol',
		outcome: 'ok',
		method: 'ping',
		clientFamily: 'other',
		clientKey: 'k1',
		registryDigest: 'd1',
		totalMs: 2,
		gateMs: 1,
		startedAt: new Date('2026-12-19T10:00:00Z'),
		...over,
	};
}

describe('isFoldablePing', () => {
	it('folds only an answered ping without a trace id', () => {
		expect(isFoldablePing(pingRow())).toBe(true);
		expect(isFoldablePing(pingRow({ method: 'tools/list' }))).toBe(false);
		expect(isFoldablePing(pingRow({ outcome: 'internal_error' }))).toBe(false);
		expect(isFoldablePing(pingRow({ stage: 'envelope', outcome: 'forbidden_origin' }))).toBe(false);
		expect(isFoldablePing(pingRow({ traceId: 'a'.repeat(32) }))).toBe(false);
	});
});

describe('createPingFold', () => {
	it('folds pings of one caller into one row with their count and the slowest timings', () => {
		const fold = createPingFold({ entryCap: 4, flushCount: 100 });
		fold.hold(pingRow());
		fold.hold(pingRow({ totalMs: 9, gateMs: 1200, startedAt: new Date('2026-12-19T10:03:00Z') }));
		fold.hold(pingRow());

		const [row, ...rest] = fold.take();
		expect(rest).toHaveLength(0);
		expect(row.observedCount).toBe(3);
		expect(row.totalMs).toBe(9);
		expect(row.gateMs).toBe(1200);
		expect(row.startedAt).toEqual(new Date('2026-12-19T10:00:00Z'));
		expect(fold.take()).toHaveLength(0);
	});

	it('never folds across a UTC day, a surface, a traffic class or a caller', () => {
		const fold = createPingFold({ entryCap: 8, flushCount: 100 });
		fold.hold(pingRow());
		fold.hold(pingRow({ startedAt: new Date('2026-12-20T00:00:01Z') }));
		fold.hold(pingRow({ surface: 'admin', traffic: 'self' }));
		fold.hold(pingRow({ traffic: 'self' }));
		fold.hold(pingRow({ clientKey: 'k2' }));

		expect(fold.take()).toHaveLength(5);
	});

	it('refuses a new caller once the entry cap is reached and keeps counting the held ones', () => {
		const fold = createPingFold({ entryCap: 2, flushCount: 100 });
		expect(fold.hold(pingRow({ clientKey: 'a' }))).toBe(true);
		expect(fold.hold(pingRow({ clientKey: 'b' }))).toBe(true);
		expect(fold.hold(pingRow({ clientKey: 'c' }))).toBe(false);
		expect(fold.hold(pingRow({ clientKey: 'a' }))).toBe(true);
		expect(fold.heldPings()).toBe(3);
	});

	it('is due once one entry reaches the flush count', () => {
		const fold = createPingFold({ entryCap: 2, flushCount: 3 });
		fold.hold(pingRow());
		fold.hold(pingRow());
		expect(fold.due()).toBe(false);
		fold.hold(pingRow());
		expect(fold.due()).toBe(true);
	});
});
