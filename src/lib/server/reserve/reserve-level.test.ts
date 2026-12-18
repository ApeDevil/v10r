import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANALYTICS_WRITE_SPACING } from '#lib/server/analytics/config.ts';
import { REDIS_COMMAND_RESERVE } from './config';
import {
	createReserveGauge,
	initialReserve,
	nextReserve,
	projectedShare,
	type ReserveLevel,
	type ReservePolicy,
	type ReserveReading,
	type ReserveSignal,
	type ReserveState,
} from './reserve-level';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const PERIOD_START = Date.parse('2026-12-01T00:00:00Z');
const RESET = Date.parse('2027-01-01T00:00:00Z');
const LIMIT = 500_000;

const POLICY: ReservePolicy = { ...REDIS_COMMAND_RESERVE, enabled: true };

function reading(used: number, observedAt: number, overrides: Partial<ReserveReading> = {}): ReserveReading {
	return { used, limit: LIMIT, periodStartsAt: PERIOD_START, resetsAt: RESET, observedAt, ...overrides };
}

function walk(signals: Array<[number, ReserveSignal]>, policy = POLICY): ReserveLevel[] {
	let state: ReserveState = initialReserve(policy, signals[0][0]);
	return signals.map(([at, signal]) => {
		state = nextReserve(state, signal, policy, at);
		return state.level;
	});
}

const seen = (used: number, at: number): [number, ReserveSignal] => [
	at,
	{ reading: reading(used, at), refused: false },
];

describe('projectedShare — velocity and time to reset', () => {
	it('projects the share already used while neither rate span is long enough', () => {
		expect(projectedShare(reading(1_000, PERIOD_START + MINUTE), 0, HOUR)).toBe(1_000 / LIMIT);
	});

	it('projects the period average to the reset', () => {
		const halfway = PERIOD_START + (RESET - PERIOD_START) / 2;
		expect(projectedShare(reading(200_000, halfway), 0, HOUR)).toBeCloseTo(0.8, 6);
	});

	it('takes the faster recent rate, so a surge late in the period counts at once', () => {
		const late = RESET - 2 * DAY;
		const surge = 50_000 / DAY;
		expect(projectedShare(reading(300_000, late), 0, HOUR)).toBeLessThan(0.7);
		expect(projectedShare(reading(300_000, late), surge, HOUR)).toBeCloseTo(0.8, 6);
	});

	it('counts less and less of a rate as the reset nears', () => {
		const rate = 20_000 / DAY;
		const early = projectedShare(reading(100_000, RESET - 20 * DAY), rate, HOUR);
		const late = projectedShare(reading(100_000, RESET - HOUR), rate, HOUR);
		expect(early).toBeGreaterThan(late);
		expect(late).toBeCloseTo(100_000 / LIMIT, 2);
	});
});

describe('nextReserve — transitions', () => {
	const at = (days: number) => PERIOD_START + days * DAY;

	it('rises straight to the level the projection reaches, skipping levels', () => {
		expect(walk([seen(10_000, at(5)), seen(150_000, at(10))])).toEqual(['normal', 'essential']);
	});

	it('is exhausted when the allowance is used up or the provider refuses, whatever the projection', () => {
		expect(walk([seen(LIMIT, at(30))])).toEqual(['exhausted']);
		expect(walk([[at(1), { reading: reading(10, at(1)), refused: true }]])).toEqual(['exhausted']);
		expect(walk([[at(1), { reading: null, refused: true }]])).toEqual(['exhausted']);
	});

	it('steps down one level per hold once the projection is a margin below, never jumping to normal', () => {
		const levels = walk([
			[at(10), { reading: null, refused: true }],
			seen(1_000, at(10) + MINUTE),
			seen(1_000, at(10) + 10 * MINUTE),
			seen(1_000, at(10) + 16 * MINUTE),
			seen(1_000, at(10) + 31 * MINUTE),
			seen(1_000, at(10) + 46 * MINUTE),
			seen(1_000, at(10) + 61 * MINUTE),
			seen(1_000, at(10) + 120 * MINUTE),
		]);
		expect(levels).toEqual([
			'exhausted',
			'exhausted',
			'exhausted',
			'essential',
			'restricted',
			'economy',
			'normal',
			'normal',
		]);
	});

	it('resists oscillation: a projection wandering around a threshold changes the level once', () => {
		const halfway = PERIOD_START + (RESET - PERIOD_START) / 2;
		const atShare = (share: number) => (share * LIMIT) / 2;
		const signals: Array<[number, ReserveSignal]> = [];
		for (let step = 0; step < 48; step++) {
			const wobble = step % 2 === 0 ? 0.83 : 0.77;
			signals.push(seen(atShare(wobble), halfway + step * 5 * MINUTE));
		}
		const levels = walk(signals);
		const changes = levels.filter((level, i) => i > 0 && level !== levels[i - 1]).length;
		expect(levels[0]).toBe('economy');
		expect(changes).toBe(0);
	});

	it('steps down one level per hold after the reset, from a reading of the new period', () => {
		const lateDecember = reading(499_500, RESET - 2 * HOUR);
		const january = { periodStartsAt: RESET, resetsAt: Date.parse('2027-02-01T00:00:00Z') };
		const levels = walk([
			[RESET - 2 * HOUR, { reading: lateDecember, refused: false }],
			[RESET + MINUTE, { reading: reading(50, RESET + MINUTE, january), refused: false }],
			[RESET + 10 * MINUTE, { reading: reading(600, RESET + 10 * MINUTE, january), refused: false }],
			[RESET + 16 * MINUTE, { reading: reading(900, RESET + 16 * MINUTE, january), refused: false }],
		]);
		expect(levels).toEqual(['restricted', 'economy', 'economy', 'normal']);
	});
});

describe('nextReserve — missing and stale signals', () => {
	const at = (hours: number) => PERIOD_START + 10 * DAY + hours * HOUR;

	it('starts at the unknown level and stays there with no reading at all', () => {
		expect(walk([0, 1, 2].map((h) => [at(h), { reading: null, refused: false }]))).toEqual([
			'normal',
			'normal',
			'normal',
		]);
	});

	it('keeps a reading until it is stale, then moves toward the unknown level one step per hold', () => {
		const last = reading(210_000, at(0));
		const levels = walk([
			[at(0), { reading: last, refused: false }],
			[at(0.9), { reading: last, refused: false }],
			[at(1.1), { reading: last, refused: false }],
			[at(1.4), { reading: last, refused: false }],
			[at(1.7), { reading: null, refused: false }],
		]);
		expect(levels).toEqual(['essential', 'essential', 'restricted', 'economy', 'normal']);
	});

	it('ignores a reading whose period has already reset', () => {
		const old = reading(LIMIT - 1, RESET - MINUTE);
		expect(walk([[RESET + MINUTE, { reading: old, refused: false }]])).toEqual(['normal']);
	});

	it('rises to a stricter unknown level at once when the owner chooses one', () => {
		const cautious = { ...POLICY, unknownLevel: 'economy' as const };
		expect(walk([[at(0), { reading: null, refused: false }]], cautious)).toEqual(['economy']);
	});

	it('ignores a reading with no limit or a non-number count', () => {
		const levels = walk([
			[at(0), { reading: reading(5, at(0), { limit: 0 }), refused: false }],
			[at(1), { reading: reading(Number.NaN, at(1)), refused: false }],
		]);
		expect(levels).toEqual(['normal', 'normal']);
	});
});

describe('createReserveGauge', () => {
	it('is normal and reads no signal while the policy is off', () => {
		let reads = 0;
		const gauge = createReserveGauge({
			policy: REDIS_COMMAND_RESERVE,
			signal: () => {
				reads++;
				return { reading: null, refused: true };
			},
		});
		expect(REDIS_COMMAND_RESERVE.enabled).toBe(false);
		expect(gauge.level()).toBe('normal');
		expect(reads).toBe(0);
	});

	it('counts its transitions', () => {
		let refused = true;
		let t = PERIOD_START;
		const gauge = createReserveGauge({ policy: POLICY, signal: () => ({ reading: null, refused }), now: () => t });
		expect(gauge.level()).toBe('exhausted');
		refused = false;
		for (let step = 0; step < 4; step++) {
			t += POLICY.holdMs;
			gauge.level();
		}
		expect(gauge.level()).toBe('normal');
		expect(gauge.transitions()).toBe(5);
	});
});

interface MonthOutcome {
	used: number;
	analyticsCommands: number;
	exhaustedOnDay: number | null;
	transitions: number;
	minutesAt: Record<ReserveLevel, number>;
}

/**
 * A modelled month, not measured traffic: other work spends a fixed daily count, and each busy
 * instance's analytics buffers send up to two writes a minute, spaced by the reserve level. A
 * reading arrives every 5 minutes, 15 minutes late.
 */
function month(enabled: boolean, otherPerDay: number, instances: number): MonthOutcome {
	const step = 5 * MINUTE;
	const lag = 15 * MINUTE;
	const writesPerStep = instances * 2 * 5;
	const history: Array<{ at: number; used: number }> = [];
	let used = 0;
	let analyticsCommands = 0;
	let exhaustedOnDay: number | null = null;
	let t = PERIOD_START;
	const visible = () => {
		const seenAt = t - lag;
		const known = history.filter((h) => h.at <= seenAt).at(-1);
		return known ? reading(known.used, known.at) : null;
	};
	const gauge = createReserveGauge({
		policy: { ...POLICY, enabled },
		signal: () => ({ reading: visible(), refused: used >= LIMIT }),
		now: () => t,
	});
	const minutesAt: Record<ReserveLevel, number> = { normal: 0, economy: 0, restricted: 0, essential: 0, exhausted: 0 };
	for (; t < RESET; t += step) {
		const level = gauge.level();
		minutesAt[level] += step / MINUTE;
		const spacing = ANALYTICS_WRITE_SPACING[level];
		const analytics = used >= LIMIT ? 0 : Number.isFinite(spacing) ? writesPerStep / spacing : 0;
		const other = used >= LIMIT ? 0 : (otherPerDay * step) / DAY;
		used = Math.min(LIMIT, used + analytics + other);
		analyticsCommands += analytics;
		if (used >= LIMIT && exhaustedOnDay === null) exhaustedOnDay = (t - PERIOD_START) / DAY;
		history.push({ at: t, used });
	}
	return { used, analyticsCommands, exhaustedOnDay, transitions: gauge.transitions(), minutesAt };
}

describe('a modelled month of Upstash commands', () => {
	it('runs out on day 25 without the reserve and keeps service to the reset with it', () => {
		const without = month(false, 8_000, 4);
		const withReserve = month(true, 8_000, 4);
		if (process.env.RESERVE_REPORT) console.log(JSON.stringify({ without, withReserve }));
		expect(without.exhaustedOnDay).toBeGreaterThan(24);
		expect(without.exhaustedOnDay).toBeLessThan(26);
		expect(withReserve.exhaustedOnDay).toBeNull();
		expect(withReserve.used).toBeLessThan(LIMIT);
		expect(withReserve.analyticsCommands).toBeLessThan(without.analyticsCommands * 0.45);
		expect(withReserve.transitions).toBeLessThanOrEqual(12);
	});

	it('changes nothing in a month that fits the allowance', () => {
		const quiet = month(true, 4_000, 1);
		expect(quiet.minutesAt.normal).toBe(31 * 24 * 60);
		expect(quiet.analyticsCommands).toBe(month(false, 4_000, 1).analyticsCommands);
	});
});

describe('essential and protected work never reads the reserve', () => {
	const PROTECTED = ['auth', 'security', 'abuse', 'privacy', 'audit', 'entitlement', 'http', 'ai', 'db'];
	const root = join(process.cwd(), 'src/lib/server');

	function files(dir: string, out: string[] = []): string[] {
		for (const entry of readdirSync(dir)) {
			const path = join(dir, entry);
			if (statSync(path).isDirectory()) files(path, out);
			else if (/\.ts$/.test(path) && !/\.test\.ts$/.test(path)) out.push(path);
		}
		return out;
	}

	it('only analytics write cadence imports it', () => {
		const readers = files(root).filter(
			(file) => !file.includes('/reserve/') && /#lib\/server\/reserve\//.test(readFileSync(file, 'utf8')),
		);
		expect(readers.map((file) => file.replace(`${root}/`, '')).sort()).toEqual([
			'analytics/config.ts',
			'analytics/list-buffer.ts',
		]);
		expect(PROTECTED.some((domain) => readers.some((file) => file.includes(`/server/${domain}/`)))).toBe(false);
	});
});
