import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { firstUsePenaltyMs, transferMsPerKb, waitRatio } from '../../src/lib/showcases/supply/supply-adoption.ts';
import { BROADBAND, SUPPLY_ADOPTION_CASES } from '../../src/lib/showcases/supply/supply-adoption-cases.ts';
import { SLOW_PHONE } from '../../src/lib/showcases/supply/supply-adoption-examples.ts';
import adoptionRules from '../../src/lib/showcases/supply/supply-adoption-rules.json';
import { type BreakEvenPoint, NETWORK_PROFILES } from './break-even/matrix.ts';
import { fitCoefficients, summarize } from './break-even/report.ts';
import { rankVerdicts, spread } from './break-even/statistics.ts';
import { breakEvenUnusedDecodedBytes } from './break-even/transfer-model.ts';
import { readRunLog } from './break-even/trial-record.ts';

const ROOT = join(import.meta.dirname, '../..');
const RAW = join(import.meta.dirname, 'break-even/results/raw');
const LIMITS = adoptionRules.limits;
const CONDITIONS = { N1: SLOW_PHONE, N2: BROADBAND };

const log = readRunLog(join(RAW, 'base.jsonl.gz'), join(RAW, 'refine.jsonl.gz'));
const coefficients = fitCoefficients(log);
const { cells, aa } = summarize(log);

function pointWaitRatio({ world, workload, profile }: BreakEvenPoint): number {
	const conditions = CONDITIONS[profile as keyof typeof CONDITIONS];
	const contexts = Math.ceil(world.available / world.contextSize);
	const usedContexts =
		workload.locality === 'aligned' ? Math.ceil(workload.used / world.contextSize) : Math.min(workload.used, contexts);
	const sharedBytes = world.featureBytes * world.sharedFraction;
	const unusedBytes =
		(world.available - workload.used) * (world.featureBytes - sharedBytes) + (contexts - usedContexts) * sharedBytes;
	const perKb = transferMsPerKb(conditions) + LIMITS.evaluationMsPerKb.value * conditions.cpuSlowdown;
	const trips = workload.used + (sharedBytes > 0 ? usedContexts : 0);
	return waitRatio((unusedBytes / 1000) * coefficients.gzipRatio * perKb, trips * conditions.roundTripMs);
}

const measuredPoints = cells
	.filter((cell) => cell.profile !== 'N0')
	.flatMap((cell) => {
		const trials = log.trials.filter((trial) => trial.valid && trial.pointId === cell.pointId);
		const waits = (strategy: string) =>
			spread(trials.filter((trial) => trial.strategy === strategy).map((trial) => trial.sessionWaitMs));
		const verdicts = rankVerdicts(
			{ eager: waits('eager'), lazy: waits('lazy') },
			{ relative: Math.max(0.05, aa[cell.profile]), absolute: 2 },
		);
		const winner = verdicts.eager === 'wins' ? 'eager' : verdicts.lazy === 'wins' ? 'lazy' : 'inconclusive';
		return [{ id: cell.pointId, series: cell.series, ratio: pointWaitRatio(trials[0].point), winner }];
	});

describe('adoption limits against the synthetic runs of #372', () => {
	it('never contradicts a measured winner between eager and lazy', () => {
		expect(measuredPoints.length).toBeGreaterThan(50);
		const contradictions = measuredPoints.filter(
			({ ratio, winner }) =>
				(ratio <= LIMITS.startupWinsUpTo.value && winner !== 'eager') ||
				(ratio >= LIMITS.onDemandWinsFrom.value && winner !== 'lazy'),
		);
		expect(contradictions).toEqual([]);
	});

	it('places both limits at the measured edges', () => {
		const ratios = (winner: string) => measuredPoints.filter((point) => point.winner === winner).map((p) => p.ratio);
		const lastTie = Math.max(...ratios('inconclusive'));
		expect(Math.max(...ratios('eager'))).toBeCloseTo(LIMITS.startupWinsUpTo.value, 1);
		expect(Math.min(...ratios('lazy').filter((ratio) => ratio > lastTie))).toBeCloseTo(
			LIMITS.onDemandWinsFrom.value,
			1,
		);
	});

	it('uses the evaluation cost and the break-even of the fitted transfer model', () => {
		expect(coefficients.evalMsPerDecodedKb / coefficients.gzipRatio).toBeCloseTo(LIMITS.evaluationMsPerKb.value, 2);
		for (const profile of ['N1', 'N2'] as const) {
			const conditions = CONDITIONS[profile];
			const breakEvenKb = (breakEvenUnusedDecodedBytes(profile, 1, coefficients) * coefficients.gzipRatio) / 1000;
			const savedMs =
				breakEvenKb * (transferMsPerKb(conditions) + LIMITS.evaluationMsPerKb.value * conditions.cpuSlowdown);
			expect(waitRatio(savedMs, conditions.roundTripMs)).toBeCloseTo(1, 1);
			expect(conditions).toMatchObject({
				roundTripMs: NETWORK_PROFILES[profile].latencyMs,
				downloadKbps: NETWORK_PROFILES[profile].downloadKbps,
				cpuSlowdown: NETWORK_PROFILES[profile].cpuRate,
			});
		}
	});

	it('takes the rebuild loss from the random-switching point', () => {
		const random = log.trials.filter(
			(trial) =>
				trial.valid && trial.series === 'switching' && trial.profile === 'N0' && trial.pointId.includes('random'),
		);
		const wait = (strategy: string) =>
			spread(random.filter((trial) => trial.strategy === strategy).map((trial) => trial.sessionWaitMs)).median;
		expect(Math.abs(wait('adaptive') - wait('eager') - LIMITS.rebuildLoss.value)).toBeLessThanOrEqual(1);
	});
});

describe('adoption rules against the Desk run of #440', () => {
	const desk = SUPPLY_ADOPTION_CASES.find((entry) => entry.id === 'desk-playground');
	const report = readFileSync(join(ROOT, 'scripts/afs/playground-benchmark/results/3c2388c/report.md'), 'utf8');

	it('brackets every first-use penalty measured on the slow profile', () => {
		if (!desk) throw new Error('the Desk case is missing');
		const [low, high] = firstUsePenaltyMs(desk.groups[0], desk.conditions);
		const measured = report
			.split(/^### /m)
			.filter((section) => /^N1 · \S+ · C0 /.test(section))
			.flatMap((section) => [
				...section.matchAll(/^\| first activation (?:P1|T1|P2 with its preview) \|.*?\| \+(\d+) \|/gm),
			])
			.map(([, penalty]) => Number(penalty));
		expect(measured).toHaveLength(6);
		for (const penalty of measured) {
			expect(penalty).toBeGreaterThanOrEqual(low);
			expect(penalty).toBeLessThanOrEqual(high);
		}
	});

	it('takes the activation overhead of the Desk from every opening of already loaded code', () => {
		const overheads = [
			...report.matchAll(
				/^- (N[01]) \S+ C[012] (?:P1|T1|P2 with its preview)(?: \(S9\))? latency: ([+−]?)([\d.]+) ms/gm,
			),
		].map(
			([, profile, sign, ms]) =>
				((sign === '−' ? -1 : 1) * Number(ms)) / (profile === 'N1' ? SLOW_PHONE.cpuSlowdown : 1),
		);
		expect(overheads).toHaveLength(32);
		const [low, high] = desk?.groups[0].activationOverheadMs as [number, number];
		expect(Math.round(Math.max(...overheads))).toBe(high);
		expect(Math.max(0, Math.round(Math.min(...overheads)))).toBe(low);
		expect(high).toBeLessThanOrEqual(LIMITS.unmeasuredActivationOverhead.value[1]);
	});
});

describe('adoption document', () => {
	const page = readFileSync(join(ROOT, 'docs/afs/adoption.md'), 'utf8');

	it('states every limit with its value and every rule by name', () => {
		for (const [name, limit] of Object.entries(LIMITS)) {
			const value = Array.isArray(limit.value) ? limit.value.join('–') : String(limit.value);
			expect(page).toContain(`| \`${name}\` | ${value} |`);
		}
		for (const rule of Object.keys(adoptionRules.rules)) expect(page).toContain(`\`${rule}\``);
		for (const entry of SUPPLY_ADOPTION_CASES) expect(page).toContain(`\`${entry.id}\``);
	});

	it('cites sources that exist', () => {
		for (const source of Object.values(adoptionRules.sources)) expect(existsSync(join(ROOT, source))).toBe(true);
		for (const [name, rule] of Object.entries(adoptionRules.rules))
			for (const citation of rule.evidence)
				expect(Object.keys(adoptionRules.sources), name).toContain(citation.split(':')[0]);
	});
});
