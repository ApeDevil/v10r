import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AnsweredBy, CrawlSite, SiteAnswer } from './crawl-regression.ts';
import {
	answerClass,
	billedGbPerDeployment,
	checkDailyCost,
	dayCost,
	dominantPart,
	formatDailyCostReport,
	formatRegression,
	functionBundleFailures,
	measureBuildStorage,
	modelDay,
	regressionDeltas,
	retainedAtCadence,
	rollingAverages,
	sensitivity,
	targetMet,
} from './daily-cost.ts';
import rates from './daily-rates.json' with { type: 'json' };
import { MODELED_DAYS, RELEASE_CADENCES, REQUEST_CLASSES } from './daily-workload.ts';

const STORAGE = { functionBytes: 325_000_000, staticBytes: 290_000_000 };
const FILE_BYTES = 1_000;

function answer(answeredBy: AnsweredBy, extra: Partial<SiteAnswer> = {}): SiteAnswer {
	return {
		answeredBy,
		target: answeredBy === 'route' ? null : 'target',
		status: 200,
		location: null,
		contentType: 'text/html',
		headers: {},
		body: '',
		bytes: answeredBy === 'file' ? FILE_BYTES : 0,
		serviceCalls: [],
		coldStart: false,
		logLines: 0,
		...extra,
	};
}

function site(overrides: Record<string, AnsweredBy> = {}): CrawlSite & { runs: number } {
	const declared = new Map(REQUEST_CLASSES.map((requestClass) => [requestClass.address, requestClass.expect]));
	const fake = {
		runs: 0,
		async answer(address: string, _client: unknown, run: boolean) {
			if (run) fake.runs++;
			return answer(overrides[address] ?? declared.get(address) ?? 'file');
		},
	};
	return fake;
}

const classOf = (name: string) => {
	const found = REQUEST_CLASSES.find((requestClass) => requestClass.name === name);
	if (!found) throw new Error(`no class ${name}`);
	return found;
};

describe('daily cost model', () => {
	it('passes on the declared workload and never runs a function', async () => {
		const fake = site();
		const report = await checkDailyCost(fake, STORAGE);
		expect(report.failures).toEqual([]);
		expect(fake.runs).toBe(0);
		for (const day of report.days) expect(day.functionRuns).toBe(day.maxFunctionRuns);
	});

	it('declares a ceiling equal to the function runs each modeled day carries', () => {
		for (const day of MODELED_DAYS) {
			const runs = REQUEST_CLASSES.filter((requestClass) => requestClass.expect === 'function').reduce(
				(sum, requestClass) => sum + (requestClass.perDay[day.name] ?? 0),
				0,
			);
			expect(runs, day.name).toBe(day.maxFunctionRuns);
		}
	});

	it('fails a file class that runs a function, its ceilings and the targets it breaks', async () => {
		const crawler = classOf('crawler on Atlas reader state');
		const report = await checkDailyCost(site({ [crawler.address]: 'function' }), STORAGE);
		const failures = report.failures.join('\n');
		expect(failures).toContain(`${crawler.name} ${crawler.address}: declared a file, now runs 1 function(s)`);
		expect(failures).toContain(
			'idle: 5783 function runs a day, ceiling 783. Busiest: crawler on Atlas reader state 5000',
		);
		expect(failures).toMatch(/idle: modeled \$0\.05\d+ a day misses the acceptance target/);
		expect(formatDailyCostReport(report)).toMatch(/^idle .* TARGET MISS +misses C/m);
	});

	it('asks to bank a function class that became a file', async () => {
		const probe = classOf('scanner probe');
		const report = await checkDailyCost(site({ [probe.address]: 'file' }), STORAGE);
		expect(report.failures).toEqual([
			expect.stringContaining('scanner probe /.aws/config: declared a function, now answered without one'),
		]);
	});

	it('prints a declared miss with its reason without failing', async () => {
		const report = await checkDailyCost(site(), STORAGE);
		const deployDay = report.days.find((day) => day.name === 'deploy-day');
		expect(deployDay && targetMet(deployDay.today.central)).toBeNull();
		expect(formatDailyCostReport(report)).toMatch(/^deploy-day .* TARGET MISS \(declared: build minutes/m);
	});

	it('follows routing-table redirects and counts each hop as a request', async () => {
		const redirecting: CrawlSite = {
			async answer(address) {
				return address === '/from'
					? answer('route', { status: 308, location: 'https://example.test/to' })
					: answer('file');
			},
		};
		const result = await answerClass(redirecting, { ...classOf('home page'), address: '/from' });
		expect(result).toMatchObject({ hops: ['route', 'file'], functionRuns: 0, fileBytes: FILE_BYTES });
	});
});

describe('modeled day cost', () => {
	const answers = REQUEST_CLASSES.map((requestClass) => ({
		name: requestClass.name,
		address: requestClass.address,
		expect: requestClass.expect,
		hops: [requestClass.expect] as AnsweredBy[],
		functionRuns: requestClass.expect === 'function' ? 1 : 0,
		fileBytes: requestClass.expect === 'file' ? FILE_BYTES : 0,
	}));
	const day = (name: string) => {
		const found = MODELED_DAYS.find((modeled) => modeled.name === name);
		if (!found) throw new Error(name);
		return modelDay(found, answers, STORAGE);
	};

	it('separates storage, traffic and build, and orders the bounds', () => {
		const idle = day('idle');
		const billedGb = (STORAGE.functionBytes / 1e9) * rates.storage.billedPerRawFunctionGb.ratio;
		expect(idle.parts.functionStorage).toBeCloseTo(48 * billedGb * rates.storage.functionStorageGbDay.price, 10);
		expect(idle.parts.build).toBe(0);
		expect(idle.today.low).toBeLessThan(idle.today.central);
		expect(idle.today.central).toBeLessThan(idle.today.high);
		expect(idle.floor.central).toBeLessThan(idle.today.central);
		expect(idle.settled.central).toBeGreaterThan(idle.today.central);
	});

	it('applies the settled factor to function-run cost only', () => {
		const ordinary = day('ordinary');
		const factor = rates.functionRun.settled.factor;
		const storageAndBuild = ordinary.parts.functionStorage + ordinary.parts.deploymentStorage + ordinary.parts.build;
		const runs = ordinary.parts.compute + ordinary.parts.transfer;
		expect(ordinary.settled.central).toBeCloseTo(storageAndBuild + runs * factor, 10);
	});

	it('prices one deploy as build minutes and one more retained deployment', () => {
		const ordinary = day('ordinary');
		const deploy = day('deploy-day');
		expect(deploy.parts.build).toBeCloseTo(rates.build.minutesPerDeploy * rates.build.pricePerMinute, 10);
		expect(deploy.parts.functionStorage).toBeCloseTo((ordinary.parts.functionStorage * 49) / 48, 10);
		expect(deploy.functionRuns).toBe(ordinary.functionRuns);
	});

	it('prices a thousand function runs at the mix average of about $0.0033', () => {
		const ordinary = day('ordinary');
		const perThousand = ((ordinary.parts.compute + ordinary.parts.transfer) / ordinary.functionRuns) * 1000;
		expect(perThousand).toBeGreaterThan(0.003);
		expect(perThousand).toBeLessThan(0.0036);
	});

	it('names the target a cost meets', () => {
		expect(targetMet(0.01)).toBe('ambition');
		expect(targetMet(0.0101)).toBe('acceptance');
		expect(targetMet(0.05)).toBe('acceptance');
		expect(targetMet(0.0501)).toBeNull();
	});
});

describe('build storage', () => {
	it('fails function bundles above their ceiling and names the bytes', () => {
		expect(functionBundleFailures({ functionBytes: 264_000_000, staticBytes: 0 }, 264_000_000)).toEqual([]);
		expect(functionBundleFailures({ functionBytes: 300_000_000, staticBytes: 0 }, 264_000_000)).toEqual([
			expect.stringMatching(/^function bundles: 300000000 bytes, ceiling 264000000\. /),
		]);
	});

	it('counts a bundle shared by symlinked function entries once', () => {
		const dir = mkdtempSync(join(tmpdir(), 'daily-cost-'));
		const bundle = join(dir, 'functions', 'a.func');
		mkdirSync(bundle, { recursive: true });
		writeFileSync(join(bundle, 'index.mjs'), 'x'.repeat(100));
		symlinkSync(bundle, join(dir, 'functions', 'b.func'));
		symlinkSync(bundle, join(dir, 'functions', 'c.func'));
		mkdirSync(join(dir, 'static'));
		writeFileSync(join(dir, 'static', 'index.html'), 'y'.repeat(40));
		expect(measureBuildStorage(dir)).toEqual({ functionBytes: 100, staticBytes: 40 });
	});
});

describe('ambition, cadence and sensitivity', () => {
	const answers = REQUEST_CLASSES.map((requestClass) => ({
		name: requestClass.name,
		address: requestClass.address,
		expect: requestClass.expect,
		hops: [requestClass.expect] as AnsweredBy[],
		functionRuns: requestClass.expect === 'function' ? 1 : 0,
		fileBytes: requestClass.expect === 'file' ? FILE_BYTES : 0,
	}));
	const cadence = (perWeek: number) => {
		const found = RELEASE_CADENCES.find((candidate) => candidate.perWeek === perWeek);
		if (!found) throw new Error(String(perWeek));
		return found;
	};

	it('retains 30 days of releases, never fewer than the platform floor', () => {
		expect(retainedAtCadence(11.2)).toBe(48);
		expect(retainedAtCadence(2)).toBe(rates.storage.retainedDeployments.platformFloor);
		expect(retainedAtCadence(0)).toBe(21);
	});

	it('averages a week as its releases spread over seven days', () => {
		const [current] = rollingAverages(answers, STORAGE, rates, [cadence(11.2)], ['idle']);
		const traffic = { requests: 0, functionRuns: 0, fileGb: 0 };
		const noTraffic = (deploys: number) => dayCost(traffic, STORAGE, { retained: 48, deploys }).range.central;
		expect(current.retained).toBe(48);
		expect(noTraffic(1.6) - noTraffic(0)).toBeCloseTo(
			1.6 *
				(rates.build.minutesPerDeploy * rates.build.pricePerMinute +
					billedGbPerDeployment(STORAGE) * rates.storage.functionStorageGbDay.price +
					rates.storage.deploymentStorageDayPerDeployment.high / 2),
			10,
		);
		const two = rollingAverages(answers, STORAGE, rates, [cadence(2)], ['idle'])[0];
		expect(two.model.central).toBeLessThan(current.model.central);
		expect(two.settled).toBeGreaterThan(two.model.central);
	});

	it('names the largest part of a day', () => {
		expect(dominantPart({ compute: 1, transfer: 0, functionStorage: 3, deploymentStorage: 0, build: 0 })).toEqual({
			part: 'functionStorage',
			share: 0.75,
		});
	});

	it('solves each lever for the cost it may reach and reports an unreachable target', () => {
		const result = sensitivity('ordinary', cadence(2), 1, answers, STORAGE);
		const runs = result.leverLimits.find((leverLimit) => leverLimit.lever === 'functionRuns');
		const ordinaryRuns = MODELED_DAYS.find((modeled) => modeled.name === 'ordinary')?.maxFunctionRuns;
		expect(runs?.now).toBe(ordinaryRuns);
		expect(runs?.acceptance).toBeGreaterThan(runs?.ambition ?? 0);
		const atLimit = dayCost({ requests: 0, functionRuns: runs?.acceptance ?? 0, fileGb: 0 }, STORAGE, {
			retained: 21,
			deploys: 2 / 7,
		}).range.central;
		expect(atLimit).toBeLessThanOrEqual(rates.targets.acceptance + 1e-9);
		const heavy = sensitivity('ordinary', cadence(2), 1, answers, { ...STORAGE, functionBytes: 50e9 });
		expect(heavy.leverLimits.find((leverLimit) => leverLimit.lever === 'functionRuns')?.ambition).toBeNull();
	});

	it('prints both targets apart, the rolling averages and the levers', async () => {
		const text = formatDailyCostReport(await checkDailyCost(site(), STORAGE));
		expect(text).toMatch(/C = \$0\.0100 ambition, tracked apart/);
		expect(text).toMatch(/^idle .* misses C, [\d.]+ C; largest part functionStorage \d+ %$/m);
		expect(text).toMatch(/^two windows +2 +21 idle /m);
		expect(text).toMatch(/ordinary, per-run cost ×5\.4: functionRuns now \d+, C ≤ \S+, T ≤ \d+/);
	});

	it('shows what a seeded regression adds to each day, in C', async () => {
		const crawler = classOf('crawler on Atlas reader state');
		const baseline = await checkDailyCost(site(), STORAGE);
		const seeded = await checkDailyCost(site({ [crawler.address]: 'function' }), STORAGE);
		const deltas = regressionDeltas(baseline, seeded);
		expect(deltas.find((delta) => delta.day === 'crawler-wave')?.functionRuns).toBe(105_000);
		expect(deltas.every((delta) => delta.settled > delta.central)).toBe(true);
		const text = formatRegression(baseline, seeded);
		expect(text).toContain(`${crawler.name} ${crawler.address}: file became function`);
		expect(text).toMatch(/idle +\+5000 function runs a day, \+[\d.]+ C modeled/);
	});
});
