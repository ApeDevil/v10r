import { describe, expect, it } from 'vitest';
import {
	acknowledge,
	assess,
	type Charge,
	chargeWindow,
	EXIT_CODES,
	emptyState,
	exitCode,
	PROPOSED_THRESHOLDS,
	readWindow,
} from './spend-watchdog.ts';
import {
	type BillingWorld,
	recordedCharges,
	replay,
	spentBetween,
	steady,
	withSpike,
} from './spend-watchdog-replay.ts';

const PERIODS = ['2026-11-25T08:00:00.000Z', '2026-12-25T08:00:00.000Z'];
const quietV10r = steady(0.01, 2_000);
const quietOther = steady(0.02, 500);
const world = (projects: BillingWorld['projects'], extra: Partial<BillingWorld> = {}): BillingWorld => ({
	projects,
	periodStarts: PERIODS,
	creditUsd: 20,
	lagHours: 1,
	...extra,
});
const at = (iso: string) => Date.parse(iso);

describe('the reading', () => {
	it('reads two charge days with one request', () => {
		const window = chargeWindow(at('2026-12-10T20:00:00Z'));
		expect(window.days).toEqual(['2026-12-09T08:00:00.000Z', '2026-12-10T08:00:00.000Z']);
		expect(at(window.to) - at(window.from)).toBe(2 * 86_400_000);
	});

	it('counts only the target project and ignores records outside the window', () => {
		const now = at('2026-12-10T20:00:00Z');
		const charges: Charge[] = [
			...recordedCharges(world({ v10r: quietV10r, other: steady(5, 1_000_000) }), now),
			{
				ServiceName: 'Function Invocations',
				BilledCost: 99,
				EffectiveCost: 99,
				ConsumedQuantity: 9e9,
				ChargePeriodStart: '2026-12-01T08:00:00.000Z',
				BillingPeriodStart: PERIODS[0],
				Tags: { ProjectName: 'v10r' },
			},
		];
		const reading = readWindow(charges, 'v10r', now, PROPOSED_THRESHOLDS);
		expect(reading.unknown).toEqual([]);
		const invocations = Object.values(reading.days).reduce((sum, day) => sum + day.invocations, 0);
		expect(invocations).toBeCloseTo(2_000 * 35, 0);
		expect(reading.credit.state).toBe('exhausted');
	});

	it('tells project usage from the team credit', () => {
		const now = at('2026-11-27T20:00:00Z');
		const reading = readWindow(recordedCharges(world({ v10r: quietV10r }), now), 'v10r', now, PROPOSED_THRESHOLDS);
		expect(reading.credit.state).toBe('covering');
		const day = Object.values(reading.days)[0];
		expect(day.usage).toBeGreaterThan(0);
		expect(day.billed).toBe(0);
	});

	it.each([
		['an empty answer', () => [] as Charge[], 'billing answered no records'],
		[
			'an invalid amount',
			(now: number) =>
				recordedCharges(world({ v10r: quietV10r }), now).map((charge, index) =>
					index === 3 ? { ...charge, EffectiveCost: Number.NaN } : charge,
				),
			'invalid record',
		],
		[
			'usage without a project',
			(now: number) => recordedCharges(world({ v10r: quietV10r }, { untaggedUsage: steady(0.01, 10) }), now),
			'carry no project',
		],
		[
			'a delayed running day',
			(now: number) => recordedCharges(world({ v10r: quietV10r }, { lagHours: 13 }), now),
			'running charge day',
		],
		[
			'another currency',
			(now: number) =>
				recordedCharges(world({ v10r: quietV10r }), now).map((charge) => ({ ...charge, BillingCurrency: 'EUR' })),
			'invalid record',
		],
	])('makes %s unknown', (_, read, gap) => {
		const now = at('2026-12-10T20:00:00Z');
		const reading = readWindow(read(now), 'v10r', now, PROPOSED_THRESHOLDS);
		expect(reading.unknown.join(' ')).toContain(gap);
	});
});

describe('replays, every 15 minutes', () => {
	it('stays quiet on a normal day', () => {
		const { runs, state } = replay(world({ v10r: quietV10r, other: quietOther }), 'v10r', {
			from: '2026-12-10T00:00:00Z',
			until: '2026-12-11T00:00:00Z',
		});
		expect(runs[0].status).toBe('unknown');
		expect(runs.slice(1).every((run) => run.status === 'ok')).toBe(true);
		expect(state.proposedPause).toBeNull();
	});

	it('warns, then proposes one pause of v10r, within hours of a spike', () => {
		const spike = withSpike(quietV10r, '2026-12-10T12:00:00Z', '2026-12-11T12:00:00Z', 30);
		const { runs, state } = replay(world({ v10r: spike, other: quietOther }), 'v10r', {
			from: '2026-12-10T00:00:00Z',
			until: '2026-12-11T12:00:00Z',
		});
		const firstWarn = runs.find((run) => run.status !== 'ok' && run.status !== 'unknown');
		const proposals = runs.filter((run) => run.action === 'simulated-pause');
		expect(firstWarn?.at).toBe('2026-12-10T13:15:00.000Z');
		expect(proposals.map((run) => run.at)).toEqual(['2026-12-10T13:30:00.000Z']);
		expect(state.proposedPause?.project).toBe('v10r');
		const spentBeforeProposal = spentBetween(spike, '2026-12-10T12:00:00Z', proposals[0].at);
		const spikeTotal = spentBetween(spike, '2026-12-10T12:00:00Z', '2026-12-11T12:00:00Z');
		expect(spentBeforeProposal / spikeTotal).toBeLessThan(0.1);
	});

	it('detects later as the billing lag grows', () => {
		const spike = withSpike(quietV10r, '2026-12-10T12:00:00Z', '2026-12-12T12:00:00Z', 30);
		const firstProposal = (lagHours: number) =>
			replay(world({ v10r: spike }, { lagHours }), 'v10r', {
				from: '2026-12-10T00:00:00Z',
				until: '2026-12-12T12:00:00Z',
			}).runs.find((run) => run.action === 'simulated-pause')?.at;
		expect(firstProposal(1)).toBe('2026-12-10T13:30:00.000Z');
		expect(firstProposal(4)).toBe('2026-12-10T16:30:00.000Z');
		expect(firstProposal(7)).toBe('2026-12-10T19:30:00.000Z');
		expect(firstProposal(27)).toBe('2026-12-12T11:45:00.000Z');
	});

	it('never resumes, never repeats, and lets an acknowledged overage go', () => {
		const spike = withSpike(quietV10r, '2026-12-02T08:00:00Z', '2026-12-05T13:00:00Z', 30);
		const acknowledgedAt = at('2026-12-05T16:00:00Z');
		const { runs, state } = replay(world({ v10r: spike, other: quietOther }), 'v10r', {
			from: '2026-11-25T09:00:00Z',
			until: '2026-12-08T00:00:00Z',
			everyMinutes: 60,
			beforeRun: (now, current) => (now === acknowledgedAt ? acknowledge(current, now, 'cause fixed') : current),
		});
		expect(runs.filter((run) => run.action === 'simulated-pause')).toHaveLength(1);
		const beforeAck = runs.filter((run) => at(run.at) > at('2026-12-02T12:00:00Z') && at(run.at) < acknowledgedAt);
		expect(beforeAck.every((run) => run.proposedPause === 'v10r')).toBe(true);
		const afterAck = runs.filter((run) => at(run.at) >= acknowledgedAt);
		expect(afterAck.every((run) => run.status === 'ok' && run.proposedPause === null)).toBe(true);
		expect(state.proposedPause).toBeNull();
	});

	it('does not re-propose for acknowledged usage still being recorded, but does for a new spike', () => {
		const paused = withSpike(quietV10r, '2026-12-10T09:00:00Z', '2026-12-10T13:00:00Z', 30);
		const profile = withSpike(paused, '2026-12-11T09:00:00Z', '2026-12-11T20:00:00Z', 30);
		const acknowledgedAt = at('2026-12-10T13:15:00Z');
		const { runs } = replay(world({ v10r: profile }, { lagHours: 1 }), 'v10r', {
			from: '2026-12-10T08:00:00Z',
			until: '2026-12-11T20:00:00Z',
			beforeRun: (now, current) => (now === acknowledgedAt ? acknowledge(current, now, 'paused by hand') : current),
		});
		expect(runs.filter((run) => run.action === 'simulated-pause').map((run) => run.at)).toEqual([
			'2026-12-10T10:30:00.000Z',
			'2026-12-11T10:30:00.000Z',
		]);
		const tail = runs.filter((run) => at(run.at) > acknowledgedAt && at(run.at) <= at('2026-12-10T14:00:00Z'));
		expect(tail.some((run) => run.status === 'warn')).toBe(true);
		expect(tail.every((run) => run.status !== 'pause')).toBe(true);
	});

	it('crosses a period reset without a false alarm', () => {
		const { runs, state } = replay(world({ v10r: quietV10r, other: quietOther }), 'v10r', {
			from: '2026-12-20T00:00:00Z',
			until: '2026-12-26T12:00:00Z',
			everyMinutes: 60,
		});
		expect(runs.slice(1).every((run) => run.status === 'ok')).toBe(true);
		expect(Object.values(state.ledger).every((day) => day.period === PERIODS[1])).toBe(true);
		expect(runs.at(-1)?.unknown).toEqual([]);
	});

	it('acts on nothing while the data is stale', () => {
		const spike = withSpike(quietV10r, '2026-12-10T00:00:00Z', '2026-12-12T00:00:00Z', 30);
		const { runs } = replay(world({ v10r: spike }, { lagHours: 30 }), 'v10r', {
			from: '2026-12-10T12:00:00Z',
			until: '2026-12-11T12:00:00Z',
		});
		expect(runs.every((run) => run.status === 'unknown' && run.action === 'none')).toBe(true);
	});

	it('leaves v10r alone when another project spikes, and pauses only v10r when it does', () => {
		const otherSpike = replay(
			world({ v10r: quietV10r, other: withSpike(quietOther, '2026-12-10T06:00:00Z', '2026-12-11T00:00:00Z', 1000) }),
			'v10r',
			{ from: '2026-12-10T00:00:00Z', until: '2026-12-11T00:00:00Z' },
		);
		expect(otherSpike.runs.slice(1).every((run) => run.status === 'ok')).toBe(true);

		const ownSpike = replay(
			world({ v10r: withSpike(quietV10r, '2026-12-10T06:00:00Z', '2026-12-11T00:00:00Z', 30), other: quietOther }),
			'v10r',
			{ from: '2026-12-10T00:00:00Z', until: '2026-12-11T00:00:00Z' },
		);
		expect(ownSpike.state.proposedPause?.project).toBe('v10r');
	});
});

describe('actions', () => {
	const spikeWorld = world({ v10r: withSpike(quietV10r, '2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z', 30) });

	it('only reports by default', () => {
		const { runs, state } = replay(spikeWorld, 'v10r', {
			from: '2026-12-10T06:00:00Z',
			until: '2026-12-10T12:00:00Z',
			mode: 'report',
		});
		expect(runs.some((run) => run.action === 'would-pause')).toBe(true);
		expect(state.proposedPause).toBeNull();
	});

	it('records a simulated pause once for the same reading', () => {
		const { state } = replay(spikeWorld, 'v10r', { from: '2026-12-10T06:00:00Z', until: '2026-12-10T12:00:00Z' });
		const now = at('2026-12-10T12:15:00Z');
		const again = assess(state, recordedCharges(spikeWorld, now), now, 'simulate');
		expect(again.status).toBe('pause');
		expect(again.action).toBe('already-proposed');
		expect(again.next.proposedPause).toEqual(state.proposedPause);
	});

	it('gives every outcome its own exit code', () => {
		const codes = (['ok', 'warn', 'pause', 'unknown'] as const).map(exitCode);
		expect(new Set([...codes, EXIT_CODES.usage, EXIT_CODES.readFailure]).size).toBe(6);
	});

	it('starts with no baseline and no action', () => {
		expect(emptyState('v10r')).toMatchObject({ snapshot: null, acknowledgement: null, proposedPause: null });
	});
});
