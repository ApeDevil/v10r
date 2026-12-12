import { describe, expect, it } from 'vitest';
import budgets from '#lib/server/perf/budgets.json' with { type: 'json' };
import { boundedClasses, CEILING_CLASSES, readCensus, type Transfer } from './movement-census';

const transfer = (overrides: Partial<Transfer>): Transfer => ({
	name: 'scripts',
	byteClass: 'script',
	neededBy: 'view',
	requests: 1,
	decodedKb: 100,
	encodedKb: 30,
	...overrides,
});

describe('movement census', () => {
	it('reports a transfer that only an interaction needs, moved for the view', () => {
		const shard = transfer({ name: 'search shard', byteClass: 'data', neededBy: 'opening the palette' });
		const reading = readCensus([transfer({}), shard], new Set(['script', 'data']));
		expect(reading.movedBeforeUse).toEqual([shard]);
		expect(readCensus([transfer({})], new Set(['script'])).movedBeforeUse).toEqual([]);
	});

	it('reports every class that moved and that no ceiling holds', () => {
		const reading = readCensus(
			[transfer({}), transfer({ name: 'favicon', byteClass: 'icon' }), transfer({ name: 'logo', byteClass: 'image' })],
			new Set(['script']),
		);
		expect(reading.unbounded).toEqual(['image', 'icon']);
		expect(reading.classes.map((line) => [line.byteClass, line.bounded])).toEqual([
			['script', true],
			['image', false],
			['icon', false],
		]);
	});

	it('keeps decoded and encoded apart, and an unobserved encoding unknown, never its decoded size or zero', () => {
		const reading = readCensus(
			[transfer({ decodedKb: 600, encodedKb: 200 }), transfer({ byteClass: 'data', decodedKb: 290, encodedKb: null })],
			new Set(['script', 'data']),
		);
		expect(reading.decodedKb).toBe(890);
		expect(reading.encodedKnownKb).toBe(200);
		expect(reading.encodedComplete).toBe(false);
		expect(reading.classes.find((line) => line.byteClass === 'data')?.encodedKb).toBeNull();
		expect(reading.classes.find((line) => line.byteClass === 'script')?.encodedKb).toBe(200);
	});

	it('knows which classes every ratchet of this repository holds, and fails on one it does not', () => {
		expect(Object.keys(budgets.ceilings).sort()).toEqual(Object.keys(CEILING_CLASSES).sort());
		expect([...boundedClasses(budgets.ceilings)].sort()).toEqual([
			'data',
			'document',
			'font',
			'icon',
			'image',
			'model',
			'script',
			'style',
		]);
		expect(() => boundedClasses({ video_kb: 10 })).toThrow(/video_kb/);
	});
});
