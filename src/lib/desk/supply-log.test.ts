import { describe, expect, it } from 'vitest';
import { createSupplyLog, type SupplyEvent, validateSupplyEvent } from './supply-log.ts';

const clock = () => {
	let t = 0;
	return () => ++t;
};

describe('supply log', () => {
	it('stamps version, order, time and session on append', () => {
		const log = createSupplyLog('s1', clock());
		log.append({
			unit: { kind: 'shell', id: 'shell', parent: null },
			type: 'mounted',
			evidence: 'observed',
			source: 'test',
			detail: { registered: [] },
		});
		const second = log.append({
			unit: { kind: 'catalog', id: 'catalog', parent: 'shell' },
			type: 'mounted',
			evidence: 'observed',
			source: 'test',
			detail: { registered: [] },
		});
		expect(second).toMatchObject({ v: 1, seq: 2, at: 2, session: 's1' });
		expect(log.snapshot().map((e) => e.seq)).toEqual([1, 2]);
	});

	it('hands each appended event to subscribers until they leave', () => {
		const log = createSupplyLog('s1', clock());
		const seen: SupplyEvent[] = [];
		const leave = log.subscribe((e) => seen.push(e));
		const input = {
			unit: { kind: 'shell' as const, id: 'shell', parent: null },
			type: 'shown' as const,
			evidence: 'observed' as const,
			source: 'test',
			detail: {},
		};
		log.append(input);
		leave();
		log.append(input);
		expect(seen).toHaveLength(1);
	});

	it('returns a copy, so a reader cannot rewrite the log', () => {
		const log = createSupplyLog('s1', clock());
		(log.snapshot() as SupplyEvent[]).push({} as SupplyEvent);
		expect(log.snapshot()).toHaveLength(0);
	});
});

describe('validateSupplyEvent', () => {
	const base: SupplyEvent = {
		v: 1,
		seq: 1,
		at: 1,
		session: 's1',
		unit: { kind: 'code', id: 'code:sheet', parent: null },
		type: 'code-settled',
		evidence: 'observed',
		source: 'test',
		detail: { module: 'sheet', outcome: 'ok', bytes: null, cache: 'unknown' },
	};

	it('accepts an event that carries every required detail', () => {
		expect(validateSupplyEvent(base)).toEqual([]);
	});

	it('names a missing required detail', () => {
		expect(validateSupplyEvent({ ...base, detail: { module: 'sheet', outcome: 'ok', bytes: null } })).toEqual([
			'code-settled needs detail.cache',
		]);
	});

	it('refuses a zero stand-in for bytes the browser did not expose', () => {
		expect(validateSupplyEvent({ ...base, detail: { ...base.detail, bytes: 0 } })).toContain(
			'detail.bytes must be null or byte counts',
		);
	});

	it('accepts the service worker as a cache and refuses an unknown one', () => {
		expect(validateSupplyEvent({ ...base, detail: { ...base.detail, cache: 'service-worker' } })).toEqual([]);
		expect(validateSupplyEvent({ ...base, detail: { ...base.detail, cache: 'disk' } })).toEqual(['unknown cache disk']);
	});
});
