import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	clicksIn,
	hottestCelsius,
	joulesBetween,
	readPackageEnergy,
	spreadOf,
	verdictOf,
	WORKLOADS,
} from './windows.ts';

const roots: string[] = [];
function sensors(files: Record<string, string>) {
	const root = mkdtempSync(join(tmpdir(), 'energy-protocol-'));
	roots.push(root);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(root, path, '..'), { recursive: true });
		writeFileSync(join(root, path), `${text}\n`);
	}
	return root;
}
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

describe('workloads', () => {
	it('cover idle, interaction and sustained motion', () => {
		expect(new Set(Object.values(WORKLOADS).map(({ rhythm }) => rhythm))).toEqual(
			new Set(['idle', 'interaction', 'sustained']),
		);
	});

	it('end an interaction window where it began, so that every window holds the same work', () => {
		const { clicks } = WORKLOADS['interaction-unfold'];
		expect(clicksIn(WORKLOADS['interaction-unfold']) % (clicks?.selectors.length ?? 0)).toBe(0);
		expect(clicksIn(WORKLOADS['idle-scene'])).toBe(0);
	});
});

describe('a comparison of windows', () => {
	it('summarizes the middle, the range and the variation', () => {
		expect(spreadOf([4, 2, 6, 8])).toEqual({ median: 5, min: 2, max: 8, variation: expect.closeTo(51.64, 2) });
		expect(spreadOf([0, 0, 0]).variation).toBe(0);
		expect(() => spreadOf([])).toThrow('no windows');
	});

	it('calls a difference only when no window of one side reaches the other', () => {
		expect(verdictOf([1, 2, 3, 4, 5], [6, 7, 8, 9, 10])).toBe('less');
		expect(verdictOf([6, 7, 8, 9, 10], [1, 2, 3, 4, 5])).toBe('more');
		expect(verdictOf([1, 2, 3, 4, 6], [6, 7, 8, 9, 10])).toBe('no clear difference');
	});

	it('gives no verdict on fewer than five windows a side', () => {
		expect(verdictOf([1, 1, 1, 1], [9, 9, 9, 9, 9])).toBe('too few windows');
	});
});

describe('hardware readings', () => {
	const packageCounter = (at: number, energy: string) => ({
		[`intel-rapl:${at}/name`]: `package-${at}`,
		[`intel-rapl:${at}/energy_uj`]: energy,
		[`intel-rapl:${at}/max_energy_range_uj`]: '10000000',
	});

	it('are absent, never estimated, on a machine without sensors', () => {
		expect(readPackageEnergy('/no/such/place')).toEqual([]);
		expect(hottestCelsius('/no/such/place')).toBeNull();
		expect(hottestCelsius(sensors({}))).toBeNull();
		expect(joulesBetween([], [])).toBeNull();
	});

	it('add up whole packages and leave out the parts already inside them', () => {
		const root = sensors({
			...packageCounter(0, '1000000'),
			...packageCounter(1, '2000000'),
			'intel-rapl:0:0/name': 'core',
			'intel-rapl:0:0/energy_uj': '500000',
		});
		expect(readPackageEnergy(root).map(({ name }) => name)).toEqual(['package-0', 'package-1']);
	});

	it('survive a counter that wraps around within a window', () => {
		const reading = (microjoules: number) => [{ name: 'package-0', microjoules, wrapsAt: 10_000_000 }];
		expect(joulesBetween(reading(1_000_000), reading(4_000_000))).toBe(3);
		expect(joulesBetween(reading(9_000_000), reading(2_000_000))).toBe(3);
	});

	it('count as absent when a package disappears between readings', () => {
		expect(joulesBetween([{ name: 'package-0', microjoules: 1, wrapsAt: 10 }], [])).toBeNull();
	});

	it('are absent when a counter cannot be read', () => {
		expect(readPackageEnergy(sensors({ 'intel-rapl:0/name': 'package-0' }))).toEqual([]);
	});

	it('take the hottest zone', () => {
		expect(hottestCelsius(sensors({ 'thermal_zone0/temp': '41000', 'thermal_zone1/temp': '63500' }))).toBe(63.5);
	});
});
