import { describe, expect, it } from 'vitest';
import type { SupplyEvent } from '#lib/desk/supply-log.ts';
import { classifyDelivery } from './supply-delivery.ts';
import { SUPPLY_FIXTURES } from './supply-fixtures.ts';
import { checkSupplyLog } from './supply-log-checks.ts';
import { blindSpots, pictureFrames, type SupplyFrame } from './supply-picture.ts';

const adaptive = pictureFrames(SUPPLY_FIXTURES.adaptive);
const eager = pictureFrames(SUPPLY_FIXTURES.eager);

const frame = (frames: SupplyFrame[], step: string) => {
	const found = frames.find((f) => f.step === step);
	if (!found) throw new Error(`no frame ${step}`);
	return found;
};
const card = (f: SupplyFrame, place: string, item: string) => f.cards.find((c) => c.place === place && c.item === item);

describe('classifyDelivery', () => {
	const ok = (bytes: unknown, cache: string, revalidated: unknown = false) => ({
		outcome: 'ok',
		bytes,
		cache,
		revalidated,
	});

	it('counts bytes on the wire as a transfer', () => {
		expect(
			classifyDelivery(ok({ transfer: 5300, encoded: 5000, decoded: 15000 }, 'network'), 'observed'),
		).toMatchObject({ kind: 'transfer', bytes: 5300, evidence: 'observed', reason: null });
	});

	it('reads a missing resource entry for an evaluated module as reuse from memory, inferred', () => {
		expect(classifyDelivery(ok(null, 'memory'), 'observed')).toMatchObject({
			kind: 'reuse',
			store: 'memory',
			bytes: null,
			evidence: 'inferred',
		});
	});

	it('never turns sizes the browser did not expose into zero', () => {
		const delivery = classifyDelivery(ok(null, 'unknown'), 'observed');
		expect(delivery).toMatchObject({ kind: 'unknown', bytes: null, evidence: 'unknown' });
		expect(delivery.reason).toBeTruthy();
		expect(classifyDelivery(ok({ transfer: 0, encoded: 0, decoded: 0 }, 'unknown'), 'observed')).toMatchObject({
			kind: 'unknown',
			bytes: null,
		});
	});

	it('reads a header-sized transfer of a stored body as revalidation', () => {
		expect(
			classifyDelivery(ok({ transfer: 310, encoded: 6000, decoded: 18000 }, 'http-cache'), 'observed'),
		).toMatchObject({ kind: 'revalidation', bytes: 310, evidence: 'inferred' });
		expect(classifyDelivery(ok(null, 'unknown', true), 'observed').kind).toBe('unknown');
		expect(classifyDelivery(ok({ transfer: 0, encoded: 6000, decoded: 1 }, 'http-cache', true), 'observed').kind).toBe(
			'revalidation',
		);
	});

	it('keeps transferSize 0 ambiguous unless deliveryType names the cache', () => {
		const ambiguous = classifyDelivery(
			ok({ transfer: 0, encoded: 9000, decoded: 27000 }, 'service-worker'),
			'observed',
		);
		expect(ambiguous).toMatchObject({ kind: 'reuse', bytes: 0, evidence: 'unknown' });
		expect(ambiguous.reason).toEqual({ id: 'store-ambiguous' });
		expect(
			classifyDelivery(
				ok({ transfer: 0, encoded: 9000, decoded: 27000, deliveryType: 'cache' }, 'unknown'),
				'observed',
			),
		).toMatchObject({ kind: 'reuse', store: 'http-cache', evidence: 'inferred' });
	});

	it('marks a producer claim the browser contradicts as unknown and says why', () => {
		const zeroFromNetwork = classifyDelivery(ok({ transfer: 0, encoded: 9000, decoded: 27000 }, 'network'), 'observed');
		expect(zeroFromNetwork).toMatchObject({ kind: 'unknown', bytes: null, evidence: 'unknown' });
		expect(zeroFromNetwork.reason).toEqual({ id: 'producer-disagrees', values: { origin: 'network', bytes: '0' } });
		const bytesFromMemory = classifyDelivery(ok({ transfer: 9300, encoded: 9000, decoded: 1 }, 'memory'), 'observed');
		expect(bytesFromMemory).toMatchObject({ kind: 'transfer', bytes: 9300, evidence: 'unknown' });
	});

	it('keeps a staged failure simulated', () => {
		expect(classifyDelivery({ outcome: 'error', bytes: null, cache: 'unknown' }, 'simulated')).toMatchObject({
			kind: 'failed',
			evidence: 'simulated',
		});
	});
});

describe('the fixtures', () => {
	it('keep the supply log contract', () => {
		for (const fixture of Object.values(SUPPLY_FIXTURES)) {
			expect(checkSupplyLog(fixture.steps.flatMap((s) => s.events)), fixture.id).toEqual([]);
		}
	});

	it('share their steps, so the variant switch keeps the moment', () => {
		expect(eager.map((f) => f.step)).toEqual(adaptive.map((f) => f.step));
	});

	it('carry every evidence label, unknown always with its reason', () => {
		const cards = [...adaptive, ...eager].flatMap((f) => f.cards);
		for (const label of ['observed', 'inferred', 'unknown', 'simulated']) {
			expect(
				cards.some((c) => c.evidence === label),
				label,
			).toBe(true);
		}
		for (const unknown of cards.filter((c) => c.evidence === 'unknown'))
			expect(unknown.reason, unknown.key).toBeTruthy();
	});
});

describe('copy versus transfer', () => {
	it('adds only arrows to the transferred bytes', () => {
		for (const f of [...adaptive, ...eager]) {
			const arrows = f.cards.filter((c) => c.place === 'network' && c.state === 'transfer');
			expect(f.totals.transferredBytes, f.step).toBe(arrows.reduce((sum, c) => sum + (c.bytes ?? 0), 0));
		}
	});

	it('never draws an arrow for a reused copy', () => {
		const cards = [...adaptive, ...eager].flatMap((f) => f.cards);
		const reuses = cards.filter((c) => c.state === 'reuse' || (c.place === 'runtime' && c.reused > 0));
		expect(reuses.length).toBeGreaterThan(0);
		for (const reuse of reuses) expect(reuse.arrow, reuse.key).toBe(false);
	});

	it('reuses the shared chunk for the nested tool without a second transfer', () => {
		const f3 = frame(adaptive, 'F3');
		expect(f3.totals).toMatchObject({ transferred: 1, transferredBytes: 21_300 });
		expect(card(f3, 'network', 'code:shared')).toMatchObject({ state: 'reuse', bytes: null, arrow: false });
		expect(card(f3, 'runtime', 'code:shared')).toMatchObject({ state: 'active', reused: 1, evidence: 'inferred' });
	});

	it('transfers less at an adaptive cold start than at an eager one', () => {
		expect(frame(adaptive, 'F0').totals.transferredBytes).toBeLessThan(frame(eager, 'F0').totals.transferredBytes);
		expect(card(frame(adaptive, 'F0'), 'desk', 'Chart')?.state).toBe('not-loaded');
		expect(card(frame(eager, 'F0'), 'desk', 'Chart')?.state).toBe('loaded');
	});

	it('reports a reload as reuse and revalidation, not as transfer', () => {
		const f7 = frame(adaptive, 'F7');
		expect(f7.totals).toMatchObject({ transferred: 0, transferredBytes: 0, revalidated: 1, revalidatedBytes: 310 });
		expect(card(f7, 'network', 'data:sheet.json')).toMatchObject({ state: 'revalidation', arrow: true });
	});
});

describe('retained versus active', () => {
	it('keeps code on close, turns it retained and stops the work', () => {
		const f5 = frame(adaptive, 'F5');
		for (const item of ['code:sheet', 'code:shared', 'code:chart']) {
			expect(card(f5, 'runtime', item)?.state, item).toBe('retained');
		}
		expect(f5.cards.filter((c) => c.place === 'runtime' && c.kind === 'unit')).toEqual([]);
		expect(f5.changes.filter((c) => c.change === 'removed').map((c) => c.item)).toEqual([
			'panel:sheet:s1',
			'tool:chart:s1',
		]);
		expect(f5.changes.some((c) => c.change === 'removed' && c.kind === 'code')).toBe(false);
	});

	it('shows working units as active with their work count', () => {
		expect(card(frame(adaptive, 'F3'), 'runtime', 'tool:chart:s1')).toMatchObject({ state: 'active', work: 1 });
	});

	it('turns retained code active again on a same-page reopen, transferring nothing', () => {
		const f6 = frame(adaptive, 'F6');
		expect(f6.totals.transferredBytes).toBe(0);
		expect(card(f6, 'runtime', 'code:sheet')).toMatchObject({ state: 'active', reused: 1 });
		expect(card(f6, 'runtime', 'code:chart')?.state).toBe('retained');
	});

	it('empties the runtime on reload and keeps storage', () => {
		const f7 = frame(adaptive, 'F7');
		expect(card(f7, 'runtime', 'code:chart')).toBeUndefined();
		expect(card(f7, 'storage', 'code:chart')).toBeDefined();
	});
});

describe('edits', () => {
	it('keeps the edit in this browser, never on the server', () => {
		const f4 = frame(adaptive, 'F4');
		expect(f4.cards.find((c) => c.place === 'storage' && c.store === 'local-storage')).toMatchObject({
			item: 'data:sheet-edit',
			edit: 'saved',
		});
		const all = [...adaptive, ...eager].flatMap((f) => f.cards);
		expect(all.filter((c) => c.place === 'server' && (c.edit !== null || c.item === 'data:sheet-edit'))).toEqual([]);
		expect(card(frame(adaptive, 'F5'), 'runtime', 'data:sheet-edit')?.edit).toBe('saved');
		expect(card(frame(adaptive, 'F7'), 'storage', 'data:sheet-edit')?.edit).toBe('restored');
	});
});

describe('failure', () => {
	it('fails the nested tool in place, keeps the panel, and recovers on retry', () => {
		const f8 = frame(adaptive, 'F8');
		expect(card(f8, 'desk', 'Chart')).toMatchObject({ state: 'failed', retryable: true, evidence: 'simulated' });
		expect(card(f8, 'desk', 'Sheet')?.state).toBe('open');
		expect(card(f8, 'network', 'code:chart')).toMatchObject({ state: 'failed', arrow: true });
		expect(card(frame(adaptive, 'F9'), 'desk', 'Chart')?.state).toBe('open');
	});
});

describe('text alternative', () => {
	it('lists exactly the changed cards and the removed ones', () => {
		for (const f of [...adaptive, ...eager]) {
			const changed = f.cards.filter((c) => c.changed);
			const rows = f.changes.filter((c) => c.change !== 'removed');
			expect(
				rows.map((r) => `${r.place}|${r.item}|${r.change}`),
				f.step,
			).toEqual(changed.map((c) => `${c.place}|${c.item}|${c.state}`));
		}
	});

	it('names every blind spot of a frame with its reason', () => {
		const spots = blindSpots(frame(adaptive, 'F7'));
		expect(spots.length).toBeGreaterThan(0);
		for (const spot of spots) expect(spot.reason).toBeTruthy();
	});
});

describe('checkSupplyLog', () => {
	const base = (over: Partial<SupplyEvent>): SupplyEvent => ({
		v: 1,
		seq: 1,
		at: 1,
		session: 's',
		unit: { kind: 'panel', id: 'panel:x:1', parent: 'catalog' },
		type: 'shown',
		evidence: 'observed',
		source: 'test',
		detail: {},
		...over,
	});
	const invariants = (events: SupplyEvent[]) => checkSupplyLog(events).map((v) => v.invariant);

	it('flags each broken invariant', () => {
		expect(invariants([base({ seq: 2 }), base({ seq: 2 })])).toContain('seq-orders');
		expect(invariants([base({ type: 'requested', detail: { trigger: 'user', via: 'menu' } })])).toContain(
			'declared-before-requested',
		);
		const code = { kind: 'code' as const, id: 'code:x', parent: null };
		expect(
			invariants([
				base({
					type: 'code-settled',
					unit: code,
					detail: { module: 'code:x', outcome: 'ok', bytes: null, cache: 'unknown' },
				}),
			]),
		).toContain('one-settle-per-start');
		expect(invariants([base({ type: 'code-started', unit: code, detail: { module: 'code:x' } })])).toContain(
			'one-settle-per-start',
		);
		expect(
			invariants([
				base({ type: 'code-started', unit: code, detail: { module: 'code:x' } }),
				base({
					seq: 2,
					type: 'code-settled',
					unit: code,
					detail: { module: 'code:x', outcome: 'ok', bytes: { transfer: 0, encoded: 0, decoded: 0 }, cache: 'network' },
				}),
			]),
		).toEqual(['unknown-is-not-zero']);
		expect(invariants([base({ type: 'released', detail: { dependency: 'code:x', refs: -1 } })])).toContain(
			'refs-balance',
		);
		expect(
			invariants([
				base({ type: 'disposed', detail: { openWork: 0 } }),
				base({ seq: 2, type: 'work-started', detail: { work: 'timer', name: 'tick' } }),
			]),
		).toEqual(['no-work-after-dispose']);
		expect(invariants([base({ type: 'disposed', detail: { openWork: 1 } })])).toEqual(['no-work-after-dispose']);
		expect(invariants([base({ type: 'mounted', detail: {} })])).toEqual(['valid-event']);
	});
});
