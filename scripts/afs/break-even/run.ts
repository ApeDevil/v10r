import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, platform, release } from 'node:os';
import { dirname } from 'node:path';
import { type Browser, chromium } from 'playwright';
import { type FixtureServer, startFixtureServer } from './fixture-server.ts';
import {
	buildWorld,
	LOADING_STRATEGIES,
	type LoadingStrategy,
	type WorldBuild,
	type WorldShape,
} from './fixture-world.ts';
import {
	type BreakEvenPoint,
	changedFeaturesFor,
	NETWORK_PROFILES,
	planSteps,
	SERIES,
	type SeriesId,
	seriesPoints,
} from './matrix.ts';
import { refinementPoints } from './refinement.ts';
import { readTrials, type TrialRecord } from './trial-record.ts';

interface StepOutcome {
	feature: number;
	result: number;
	waitMs: number;
	createMs: number;
	useMs: number;
	totalMs: number;
	fetched: boolean;
	created: boolean;
}

interface PageSnapshot {
	ticks: number;
	active: number;
	retained: number;
	record: {
		imports: number;
		prefetched: number;
		created: number;
		disposed: number;
		loaderMs: number;
		failures: number;
	};
	entries: { name: string; start: number; end: number; transfer: number; encoded: number; decoded: number }[];
}

interface SupplyPage {
	readyAt: number;
	run(plan: {
		steps: { feature: number; input: number }[];
		thinkMs: number;
	}): Promise<{ steps: StepOutcome[]; digest: number }>;
	snapshot(): PageSnapshot;
}

declare global {
	var __supply: SupplyPage | undefined;
}

const SECONDS_BUDGET_PER_TRIAL = 45;
const ESTIMATED_GZIP_RATIO = 0.26;
const TRIALS: Record<keyof typeof NETWORK_PROFILES, number> = { N0: 5, N1: 5, N2: 5 };
const BROWSER_RECYCLE = 150;

function argument(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`);
	return index >= 0 ? process.argv[index + 1] : undefined;
}

function seededShuffle<T>(items: readonly T[], seed: number): T[] {
	const result = [...items];
	let state = seed >>> 0 || 1;
	for (let i = result.length - 1; i > 0; i--) {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		const j = state % (i + 1);
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

function worldKey(shape: WorldShape): string {
	return JSON.stringify(shape);
}

const worldCache = new Map<string, WorldBuild>();
function worldFor(shape: WorldShape): WorldBuild {
	const key = worldKey(shape);
	let world = worldCache.get(key);
	if (!world) {
		if (worldCache.size > 6) worldCache.clear();
		world = buildWorld(shape);
		worldCache.set(key, world);
	}
	return world;
}

export function exceedsBudget(point: BreakEvenPoint): boolean {
	const profile = NETWORK_PROFILES[point.profile];
	if (profile.downloadKbps === 0) return false;
	const eagerBytes = point.world.available * point.world.featureBytes * ESTIMATED_GZIP_RATIO;
	return eagerBytes / ((profile.downloadKbps * 1000) / 8) > SECONDS_BUDGET_PER_TRIAL;
}

function environment(browser: Browser, seed: number) {
	const sha = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
	return {
		sha,
		chromium: browser.version(),
		runtime: process.versions.bun ? `bun ${process.versions.bun}` : `node ${process.version}`,
		os: `${platform()} ${release()}`,
		cpu: cpus()[0]?.model ?? 'unknown',
		cores: cpus().length,
		seed,
	};
}

async function launch(server: FixtureServer): Promise<Browser> {
	return chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || undefined,
		args: [
			`--ignore-certificate-errors-spki-list=${server.spkiHash}`,
			'--disable-component-update',
			'--disable-background-networking',
		],
	});
}

async function measureTrial(
	browser: Browser,
	server: FixtureServer,
	point: BreakEvenPoint,
	strategy: LoadingStrategy,
	label: string,
	trial: number,
	order: number,
	seed: number,
): Promise<Omit<TrialRecord, 'environment'>> {
	const baseWorld = worldFor(point.world);
	const changed = changedFeaturesFor(point.cache, point.world.available);
	const measuredWorld = changed.length > 0 ? worldFor({ ...point.world, changedFeatures: changed }) : baseWorld;
	const steps = planSteps(point.world.available, point.workload, seed);
	const problems: string[] = [];
	const loadStart = loadavg()[0];
	const wallStart = performance.now();
	const context = await browser.newContext();
	try {
		server.serve(baseWorld);
		if (point.cache !== 'cold') {
			const priming = await context.newPage();
			await priming.goto(`${server.origin}/${strategy}.html`);
			await priming.waitForFunction(() => globalThis.__supply !== undefined);
			await priming.evaluate((plan) => globalThis.__supply?.run(plan), { steps, thinkMs: 0 });
			await priming.waitForTimeout(300);
			await priming.close();
		}
		server.serve(measuredWorld);
		const page = await context.newPage();
		page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
		page.on('console', (message) => {
			if (message.type() === 'error') problems.push(`console: ${message.text()}`);
		});
		page.on('response', (response) => {
			if (response.status() >= 400) problems.push(`status ${response.status()} ${response.url()}`);
			if (!response.url().startsWith(server.origin)) problems.push(`foreign origin ${response.url()}`);
		});
		const cdp = await context.newCDPSession(page);
		const profile = NETWORK_PROFILES[point.profile];
		await cdp.send('Network.enable');
		await cdp.send('Performance.enable');
		if (profile.downloadKbps > 0)
			await cdp.send('Network.emulateNetworkConditions', {
				offline: false,
				latency: profile.latencyMs,
				downloadThroughput: (profile.downloadKbps * 1000) / 8,
				uploadThroughput: (profile.uploadKbps * 1000) / 8,
			});
		if (profile.cpuRate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuRate });
		server.resetTally();
		await page.goto(`${server.origin}/${strategy}.html`, { timeout: 120_000 });
		await page.waitForFunction(() => globalThis.__supply !== undefined, undefined, { timeout: 120_000 });
		const readyAt = await page.evaluate(() => globalThis.__supply?.readyAt ?? Number.NaN);
		const outcome = await page.evaluate((plan) => globalThis.__supply?.run(plan), {
			steps,
			thinkMs: point.workload.thinkMs,
		});
		if (!outcome) throw new Error('page runtime missing');
		const ticksBefore = await page.evaluate(() => globalThis.__supply?.snapshot().ticks ?? 0);
		const metricsBefore = await cdp.send('Performance.getMetrics');
		await page.waitForTimeout(point.workload.idleMs);
		const metricsAfter = await cdp.send('Performance.getMetrics');
		await cdp.send('HeapProfiler.collectGarbage');
		const metricsHeap = await cdp.send('Performance.getMetrics');
		const snapshot = await page.evaluate(() => globalThis.__supply?.snapshot());
		if (!snapshot) throw new Error('page runtime missing');
		const tally = server.tally();
		const metric = (set: typeof metricsBefore, name: string) => set.metrics.find((m) => m.name === name)?.value ?? 0;

		const startupEntries = snapshot.entries.filter((entry) => entry.start <= readyAt);
		const seen = new Set<number>();
		const firstUse: number[] = [];
		const repeat: number[] = [];
		let recreateCount = 0;
		let recreateMs = 0;
		for (const step of outcome.steps) {
			if (!seen.has(step.feature)) {
				seen.add(step.feature);
				firstUse.push(step.totalMs);
			} else {
				repeat.push(step.totalMs);
				if (step.created) {
					recreateCount += 1;
					recreateMs += step.createMs;
				}
			}
		}
		const sortedRepeat = [...repeat].sort((a, b) => a - b);
		const world = measuredWorld;
		return {
			pointId: point.id,
			point,
			series: point.series,
			profile: point.profile,
			cache: point.cache,
			strategy: label,
			trial,
			order,
			valid: problems.length === 0,
			problems,
			readyMs: readyAt,
			initialTransfer: startupEntries.reduce((sum, entry) => sum + entry.transfer, 0),
			totalTransfer: snapshot.entries.reduce((sum, entry) => sum + entry.transfer, 0),
			totalDecoded: snapshot.entries.reduce((sum, entry) => sum + entry.decoded, 0),
			networkRequests: snapshot.entries.filter((entry) => entry.transfer > 0).length,
			reusedRequests: snapshot.entries.filter((entry) => entry.transfer === 0).length,
			serverBodyBytes: tally.bodyBytes,
			serverRequests: tally.requests,
			serverNotModified: tally.notModified,
			firstUseMs: firstUse,
			firstUseSum: firstUse.reduce((a, b) => a + b, 0),
			firstUseMax: Math.max(0, ...firstUse),
			repeatMedianMs: sortedRepeat.length ? sortedRepeat[Math.floor(sortedRepeat.length / 2)] : 0,
			recreateCount,
			recreateMs,
			stepSumMs: outcome.steps.reduce((sum, step) => sum + step.totalMs, 0),
			sessionWaitMs: readyAt + outcome.steps.reduce((sum, step) => sum + step.totalMs, 0),
			idleTicks: snapshot.ticks - ticksBefore,
			idleTaskMs: (metric(metricsAfter, 'TaskDuration') - metric(metricsBefore, 'TaskDuration')) * 1000,
			activeAtEnd: snapshot.active,
			retainedAtEnd: snapshot.retained,
			imports: snapshot.record.imports,
			prefetched: snapshot.record.prefetched,
			disposed: snapshot.record.disposed,
			loaderMs: snapshot.record.loaderMs,
			heapMb: metric(metricsHeap, 'JSHeapUsedSize') / 1_000_000,
			runtimeBytes: world.runtimeBytes[strategy],
			digest: outcome.digest,
			steps: outcome.steps.length,
			loadStart,
			loadEnd: loadavg()[0],
			wallMs: performance.now() - wallStart,
		};
	} finally {
		await context.close();
	}
}

function pointsFor(selection: string, previous: string | undefined): BreakEvenPoint[] {
	if (selection === 'refine') {
		if (!previous) throw new Error('--refine needs --from <raw results>');
		return refinementPoints(readTrials(previous));
	}
	const ids = selection === 'all' ? (Object.keys(SERIES) as SeriesId[]) : (selection.split(',') as SeriesId[]);
	return ids.flatMap((id) => {
		if (!(id in SERIES)) throw new Error(`unknown series ${id}`);
		return seriesPoints(id);
	});
}

async function main() {
	const selection = argument('series') ?? 'all';
	const output = argument('out') ?? `scripts/afs/break-even/results/raw/${new Date().toISOString().slice(0, 10)}.jsonl`;
	const trialOverride = argument('trials') ? Number(argument('trials')) : undefined;
	const seed = Number(argument('seed') ?? 372);
	const points = pointsFor(selection, argument('from'));
	mkdirSync(dirname(output), { recursive: true });
	writeFileSync(output, '', { flag: 'a' });
	const server = await startFixtureServer();
	let browser = await launch(server);
	const environmentRecord = environment(browser, seed);
	let trialsSinceLaunch = 0;
	let order = 0;
	let pointIndex = 0;
	for (const point of points) {
		pointIndex += 1;
		if (exceedsBudget(point)) {
			appendFileSync(
				output,
				`${JSON.stringify({ pointId: point.id, series: point.series, profile: point.profile, cache: point.cache, skipped: 'over the per-trial time budget; left to the model', environment: environmentRecord })}\n`,
			);
			console.log(`skip ${point.id}`);
			continue;
		}
		const labels: [LoadingStrategy, string][] =
			point.series === 'noise'
				? [
						['eager', 'eager'],
						['eager', 'eager-again'],
					]
				: LOADING_STRATEGIES.map((s) => [s, s]);
		const trials = trialOverride ?? TRIALS[point.profile];
		await measureTrial(browser, server, point, labels[0][0], 'warmup', 0, -1, seed);
		for (let trial = 1; trial <= trials; trial++) {
			for (const [strategy, label] of seededShuffle(labels, seed + trial * 31 + pointIndex * 1009)) {
				if (trialsSinceLaunch >= BROWSER_RECYCLE) {
					await browser.close();
					browser = await launch(server);
					trialsSinceLaunch = 0;
				}
				let record: Omit<TrialRecord, 'environment'> | null = null;
				for (let attempt = 0; attempt < 2 && (!record || !record.valid); attempt++) {
					record = await measureTrial(browser, server, point, strategy, label, trial, order++, seed + trial);
					trialsSinceLaunch += 1;
				}
				if (record) appendFileSync(output, `${JSON.stringify({ ...record, environment: environmentRecord })}\n`);
			}
		}
		console.log(`${pointIndex}/${points.length} ${point.id}`);
	}
	await browser.close();
	await server.close();
}

if (import.meta.main) await main();
