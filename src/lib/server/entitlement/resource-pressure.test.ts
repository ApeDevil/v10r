import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const siteSpend = vi.hoisted(() => ({ read: vi.fn(async () => 0) }));
vi.mock('#lib/server/ai/index.ts', () => ({ readSiteSpend: siteSpend.read }));

import { SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import { CALLER_CLASSES, RESOURCE_OPERATIONS } from './resource-allowances';
import {
	createPressureSensor,
	nextPressure,
	OPERATION_CRITICALITY,
	type PressurePolicy,
	RESOURCE_PRESSURES,
	readSitePressure,
	SITE_PRESSURE_POLICY,
	serviceModeFor,
} from './resource-pressure';

const CAP = 1_000;
const POLICY: PressurePolicy = SITE_PRESSURE_POLICY;

function clock(start = 0) {
	let t = start;
	return { now: () => t, advance: (ms: number) => (t += ms) };
}

function spendSource(initial: number) {
	const source = { spend: initial, failing: false, reads: 0 };
	const readSpend = async () => {
		source.reads += 1;
		if (source.failing) throw new Error('ERR max requests limit exceeded');
		return source.spend;
	};
	return { source, readSpend };
}

describe('nextPressure — levels with hysteresis', () => {
	it('enters a level at its enter share and leaves it only below its leave share', () => {
		const walk = [0.5, 0.72, 0.65, 0.59, 0.92, 0.87, 0.84, 0.61, 0.6, 0.59];
		const seen: string[] = [];
		let level: Parameters<typeof nextPressure>[0] = 'normal';
		for (const share of walk) {
			level = nextPressure(level, share, POLICY);
			seen.push(level);
		}
		expect(seen).toEqual([
			'normal',
			'constrained',
			'constrained',
			'normal',
			'critical',
			'critical',
			'constrained',
			'constrained',
			'constrained',
			'normal',
		]);
	});

	it('a new UTC day (share back to zero) returns to normal from any level', () => {
		expect(nextPressure('critical', 0, POLICY)).toBe('normal');
		expect(nextPressure('constrained', 0, POLICY)).toBe('normal');
	});
});

describe('createPressureSensor', () => {
	it('starts unread and reads on first demand', async () => {
		const { source, readSpend } = spendSource(750);
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: clock().now });
		expect(await sensor.read()).toEqual({ pressure: 'constrained', share: 0.75 });
		expect(source.reads).toBe(1);
	});

	it('reuses a reading inside its validity window and refreshes after it', async () => {
		const { source, readSpend } = spendSource(100);
		const time = clock();
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: time.now });
		await sensor.read();
		source.spend = 950;
		time.advance(POLICY.freshForMs - 1);
		expect((await sensor.read()).pressure).toBe('normal');
		time.advance(1);
		expect((await sensor.read()).pressure).toBe('critical');
		expect(source.reads).toBe(2);
	});

	it('a burst shares one read in flight (no retry storm on the shared count)', async () => {
		const { source, readSpend } = spendSource(100);
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: clock().now });
		const readings = await Promise.all(Array.from({ length: 1_000 }, () => sensor.read()));
		expect(source.reads).toBe(1);
		expect(new Set(readings.map((r) => r.pressure))).toEqual(new Set(['normal']));
	});

	it('an unreadable count is unknown, never normal', async () => {
		const { source, readSpend } = spendSource(0);
		source.failing = true;
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: clock().now });
		expect(await sensor.read()).toEqual({ pressure: 'unknown', share: null });
	});

	it('a non-numeric spend is unknown', async () => {
		const sensor = createPressureSensor({ readSpend: async () => Number.NaN, cap: CAP, now: clock().now });
		expect((await sensor.read()).pressure).toBe('unknown');
	});

	it('a sustained outage backs off: a read every second for an hour makes few attempts', async () => {
		const { source, readSpend } = spendSource(0);
		source.failing = true;
		const time = clock();
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: time.now, random: () => 0 });
		const levels = new Set<string>();
		for (let second = 0; second < 3_600; second++) {
			levels.add((await sensor.read()).pressure);
			time.advance(1_000);
		}
		expect(levels).toEqual(new Set(['unknown']));
		const maxAttempts = Math.ceil(3_600_000 / (POLICY.unreadableHoldMaxMs / 2)) + 5;
		expect(source.reads).toBeLessThanOrEqual(maxAttempts);
		expect(source.reads).toBeGreaterThan(1);
	});

	it('jitter spreads the next attempt within half to all of the hold', async () => {
		for (const [random, waited] of [
			[0, POLICY.unreadableHoldMs / 2],
			[0.999_999, POLICY.unreadableHoldMs],
		] as const) {
			const { source, readSpend } = spendSource(0);
			source.failing = true;
			const time = clock();
			const sensor = createPressureSensor({ readSpend, cap: CAP, now: time.now, random: () => random });
			await sensor.read();
			time.advance(waited - 1);
			await sensor.read();
			expect(source.reads).toBe(1);
			time.advance(1);
			await sensor.read();
			expect(source.reads).toBe(2);
		}
	});

	it('recovers on the first readable attempt after the hold, keeping the level it had before', async () => {
		const { source, readSpend } = spendSource(950);
		const time = clock();
		const sensor = createPressureSensor({ readSpend, cap: CAP, now: time.now, random: () => 1 });
		expect((await sensor.read()).pressure).toBe('critical');
		time.advance(POLICY.freshForMs);
		source.failing = true;
		expect((await sensor.read()).pressure).toBe('unknown');
		source.failing = false;
		source.spend = 870;
		time.advance(POLICY.unreadableHoldMs - 1);
		expect((await sensor.read()).pressure).toBe('unknown');
		time.advance(1);
		expect(await sensor.read()).toEqual({ pressure: 'critical', share: 0.87 });
	});

	it('instances on one shared count agree and each spends at most one read per window', async () => {
		const { source, readSpend } = spendSource(0);
		const time = clock();
		const instances = Array.from({ length: 8 }, () => createPressureSensor({ readSpend, cap: CAP, now: time.now }));
		for (const spend of [200, 720, 650, 930]) {
			source.spend = spend;
			const before = source.reads;
			const levels = await Promise.all(
				instances.flatMap((sensor) => Array.from({ length: 25 }, () => sensor.read().then((r) => r.pressure))),
			);
			expect(new Set(levels).size).toBe(1);
			expect(source.reads - before).toBeLessThanOrEqual(instances.length);
			time.advance(POLICY.freshForMs);
		}
	});
});

describe('serviceModeFor — criticality decides what pressure may change', () => {
	it('essential and required work is live at every pressure, for every caller', () => {
		for (const operation of RESOURCE_OPERATIONS.filter((op) => OPERATION_CRITICALITY[op] !== 'optional')) {
			for (const callerClass of CALLER_CLASSES) {
				for (const pressure of RESOURCE_PRESSURES) {
					expect(serviceModeFor(operation, callerClass, pressure)).toBe('live');
				}
			}
		}
	});

	it('public reading, rendering and personal pages are essential', () => {
		expect(OPERATION_CRITICALITY['public-reading']).toBe('essential');
		expect(OPERATION_CRITICALITY['public-render']).toBe('essential');
		expect(OPERATION_CRITICALITY['personal-render']).toBe('essential');
	});

	it('optional work: live when normal, accounts only when constrained, prepared when critical or unknown', () => {
		const op = 'model-inference-showcase';
		expect(serviceModeFor(op, 'public', 'normal')).toBe('live');
		expect(serviceModeFor(op, 'public', 'constrained')).toBe('prepared');
		expect(serviceModeFor(op, 'registered', 'constrained')).toBe('live');
		expect(serviceModeFor(op, 'entitled', 'constrained')).toBe('live');
		for (const callerClass of CALLER_CLASSES) {
			expect(serviceModeFor(op, callerClass, 'critical')).toBe('prepared');
			expect(serviceModeFor(op, callerClass, 'unknown')).toBe('prepared');
		}
	});
});

describe('readSitePressure', () => {
	it('reads the site spend against the site cap', async () => {
		siteSpend.read.mockResolvedValueOnce(SITE_DAILY_TOKEN_CAP * 0.95);
		expect(await readSitePressure()).toEqual({ pressure: 'critical', share: 0.95 });
	});
});

describe('protected domains never read resource pressure', () => {
	const PROTECTED = ['auth', 'security', 'abuse', 'privacy', 'audit'];
	const root = join(process.cwd(), 'src/lib/server');

	function files(dir: string, out: string[] = []): string[] {
		for (const entry of readdirSync(dir)) {
			const path = join(dir, entry);
			if (statSync(path).isDirectory()) files(path, out);
			else if (/\.ts$/.test(path) && !/\.test\.ts$/.test(path)) out.push(path);
		}
		return out;
	}

	it('auth, security, abuse, privacy and audit stay outside the pressure policy', () => {
		const offenders = PROTECTED.flatMap((domain) => {
			const dir = join(root, domain);
			try {
				statSync(dir);
			} catch {
				return [];
			}
			return files(dir).filter((file) =>
				/resource-pressure|readSitePressure|serviceModeFor/.test(readFileSync(file, 'utf8')),
			);
		});
		expect(offenders).toEqual([]);
	});
});
