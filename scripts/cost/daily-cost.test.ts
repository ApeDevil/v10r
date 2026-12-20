import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AnsweredBy, CrawlSite, SiteAnswer } from './crawl-regression.ts';
import {
	answerClass,
	checkDailyCost,
	formatDailyCostReport,
	functionBundleFailures,
	measureBuildStorage,
	modelDay,
	targetMet,
} from './daily-cost.ts';
import rates from './daily-rates.json' with { type: 'json' };
import { MODELED_DAYS, REQUEST_CLASSES } from './daily-workload.ts';

const STORAGE = { functionBytes: 325_000_000, staticBytes: 290_000_000 };
const FILE_BYTES = 1_000;

function answer(answeredBy: AnsweredBy, extra: Partial<SiteAnswer> = {}): SiteAnswer {
	return {
		answeredBy,
		target: answeredBy === 'route' ? null : 'target',
		status: 200,
		location: null,
		contentType: 'text/html',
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
		expect(formatDailyCostReport(report)).toMatch(/^idle .* TARGET MISS$/m);
	});

	it('asks to bank a function class that became a file', async () => {
		const manifest = classOf('web app manifest');
		const report = await checkDailyCost(site({ [manifest.address]: 'file' }), STORAGE);
		expect(report.failures).toEqual([
			expect.stringContaining('web app manifest /manifest.webmanifest: declared a function, now answered without one'),
		]);
	});

	it('prints a declared miss with its reason without failing', async () => {
		const report = await checkDailyCost(site(), STORAGE);
		const ordinary = report.days.find((day) => day.name === 'ordinary');
		expect(ordinary && targetMet(ordinary.today.central)).toBeNull();
		expect(formatDailyCostReport(report)).toMatch(/^ordinary .* TARGET MISS \(declared: storage of 48 retained/m);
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
		const perThousand = (ordinary.parts.traffic / ordinary.functionRuns) * 1000;
		expect(perThousand).toBeGreaterThan(0.003);
		expect(perThousand).toBeLessThan(0.0036);
	});

	it('names the target a cost meets', () => {
		expect(targetMet(0.02)).toBe('goal');
		expect(targetMet(0.0201)).toBe('acceptance');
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
