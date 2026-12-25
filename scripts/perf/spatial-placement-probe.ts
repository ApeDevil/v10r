/**
 * Spatial placement probe: the unfold of #413 with its work placed on the page, in a worker or in the graphics path.
 * Cost and pictures shown in motion, first picture, what crosses between threads, changing direction half way, memory
 * held, and whether every placement draws the same picture.
 *
 *   node --experimental-strip-types scripts/perf/spatial-placement-probe.ts [--only motion,first,transfer,change,memory,pictures] [--profiles low-phone] [--placements svg,gl-worker] [--runs 5] [--write]
 *   … --gpu   uses the machine's graphics processor and refuses to run without one
 *
 * It builds its own page. `--write` keeps rows in spatial-placement/results.json, under `software` or `gpu` and never
 * mixed. What it shows and does not: spatial-placement/README.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, chromium, type Page } from 'playwright';
import { build } from 'vite';
import { percentile } from './frame-bottleneck/frame-trace.ts';
import { comparePictures, type PictureDifference } from './spatial-placement/compare-pictures.ts';
import { PASS_FORMS } from './spatial-placement/placement-page.ts';
import {
	PICTURES,
	PLACEMENT_NAMES,
	usesCanvas,
	type Waiting,
	type WorkPlacement,
} from './spatial-placement/placements.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const asked = <T extends string>(name: string, all: readonly T[]): T[] => {
	const only = option(name)?.split(',');
	return all.filter((one) => !only || only.includes(one));
};
const PARTS = asked('only', ['motion', 'first', 'transfer', 'change', 'memory', 'pictures']);
const PLACED = asked('placements', PLACEMENT_NAMES);
const RUNS = Number(option('runs') ?? 5);
const GPU = args.includes('--gpu');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'scripts/perf/spatial-placement/results.json');

const PROFILES = {
	desktop: { width: 1280, height: 900, pixelRatio: 1, touch: false, cpuSlowdown: 1 },
	'mid-phone': { width: 412, height: 915, pixelRatio: 2.625, touch: true, cpuSlowdown: 4 },
	'low-phone': { width: 360, height: 800, pixelRatio: 2, touch: true, cpuSlowdown: 6 },
};
type ProfileName = keyof typeof PROFILES;
const profiles = asked('profiles', Object.keys(PROFILES) as ProfileName[]);

const UNFOLDS = 3;
const ECHOES = 200;

async function builtPage(): Promise<string> {
	const outDir = mkdtempSync(join(tmpdir(), 'spatial-placement-'));
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'error',
		publicDir: false,
		base: './',
		plugins: [svelte({ configFile: false })],
		worker: { format: 'es' },
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			assetsInlineLimit: 0,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/spatial-placement/mount-page.ts'),
				output: { entryFileNames: 'page.js', assetFileNames: 'assets/[name][extname]' },
			},
		},
	});
	writeFileSync(
		join(outDir, 'index.html'),
		'<!doctype html><html lang="en" data-palette="P0"><meta name="viewport" content="width=device-width"><title>Placements</title><link rel="stylesheet" href="assets/mount-page.css"><body><script type="module" src="page.js"></script>',
	);
	return outDir;
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function served(dir: string) {
	const fetched = new Map<string, number>();
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const file = path === '/' ? 'index.html' : path.slice(1);
		if (!existsSync(join(dir, file))) return response.writeHead(404).end();
		const body = readFileSync(join(dir, file));
		fetched.set(file, gzipSync(body).length);
		response
			.writeHead(200, {
				'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
				'cross-origin-opener-policy': 'same-origin',
				'cross-origin-embedder-policy': 'require-corp',
			})
			.end(body);
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return { origin: `http://localhost:${(server.address() as AddressInfo).port}/`, fetched, stop: () => server.close() };
}

interface Opening {
	placement: WorkPlacement;
	profile: ProfileName;
	onePixel?: boolean;
	dark?: boolean;
	unslowed?: boolean;
}

async function opened(browser: Browser, origin: string, { placement, profile, onePixel, dark, unslowed }: Opening) {
	const { width, height, pixelRatio, touch, cpuSlowdown } = PROFILES[profile];
	const slowdown = unslowed ? 1 : cpuSlowdown;
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: pixelRatio,
		hasTouch: touch,
		isMobile: touch,
	});
	const page = await context.newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	const query = `placement=${placement}&slowdown=${slowdown}${onePixel ? '&one-pixel' : ''}${dark ? '&dark' : ''}`;
	await page.goto(`${origin}?${query}`);
	await page.waitForFunction(() => window.placementPage);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	if (slowdown > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
	const busyMs = async () => {
		const { metrics } = await cdp.send('Performance.getMetrics');
		return (metrics.find(({ name }) => name === 'TaskDuration')?.value ?? 0) * 1000;
	};
	return { page, busyMs, close: () => context.close() };
}

const round = (value: number) => Math.round(value * 100) / 100;
const spread = (values: number[]) => ({
	median: round(percentile(values, 0.5)),
	min: round(Math.min(...values)),
	max: round(Math.max(...values)),
});

/** In turn and back again, so that a machine growing slower does not favour whoever comes first. */
async function inTurns<T>(rows: readonly T[], visit: (row: T) => Promise<void>) {
	for (let run = 0; run < RUNS; run++) for (const row of run % 2 ? [...rows].reverse() : rows) await visit(row);
}

const pixelsOf = (placement: WorkPlacement) => {
	if (!usesCanvas(placement)) return [false];
	return [false, true];
};

type Rows = Record<string, unknown>;

async function motion(browser: Browser, origin: string, profile: ProfileName): Promise<Rows> {
	const rows = PLACED.flatMap((placement) => pixelsOf(placement).map((onePixel) => ({ placement, onePixel })));
	const seen = new Map(
		rows.map((row) => [
			row,
			{
				busy: [] as number[],
				pictures: [] as number[],
				p50: [] as number[],
				latencies: [] as number[],
				gaps: [] as number[],
				frames: [] as number[],
				work: [] as number[],
			},
		]),
	);
	await inTurns(rows, async (row) => {
		const { page, busyMs, close } = await opened(browser, origin, { ...row, profile });
		await page.evaluate(() => window.placementPage.start());
		await page.evaluate(() => window.placementPage.move(2));
		const before = await busyMs();
		const report = await page.evaluate((times) => window.placementPage.move(times), UNFOLDS);
		const busy = (await busyMs()) - before;
		await close();
		const known = seen.get(row);
		known?.busy.push(busy / (UNFOLDS * 2));
		known?.pictures.push(report.pictures / (UNFOLDS * 2));
		known?.p50.push(percentile(report.gaps, 0.5));
		known?.latencies.push(...report.latencies);
		known?.gaps.push(...report.gaps);
		known?.frames.push(...report.frames);
		known?.work.push(...report.workMs);
	});
	return Object.fromEntries(
		[...seen].map(([{ placement, onePixel }, { busy, pictures, p50, latencies, gaps, frames, work }]) => [
			`${placement}${onePixel ? ' · one pixel' : ''}`,
			{
				pageBusyPerMotion: spread(busy),
				picturesPerMotion: spread(pictures),
				gapP50PerRun: spread(p50),
				gapP95: round(percentile(gaps, 0.95)),
				latencyP50: round(percentile(latencies, 0.5)),
				latencyP95: round(percentile(latencies, 0.95)),
				pageFrameP95: round(percentile(frames, 0.95)),
				workP50: round(percentile(work, 0.5)),
				workP95: round(percentile(work, 0.95)),
			},
		]),
	);
}

async function first(browser: Browser, origin: string, fetched: Map<string, number>, profile: ProfileName) {
	const placed = PLACED.filter((placement) => placement !== 'nothing');
	const seen = new Map(
		placed.map((placement) => [placement, { first: [] as number[], second: [] as number[], bytes: 0 }]),
	);
	await inTurns(placed, async (placement) => {
		const { page, close } = await opened(browser, origin, { placement, profile, onePixel: usesCanvas(placement) });
		fetched.clear();
		const known = seen.get(placement);
		known?.first.push(await page.evaluate(() => window.placementPage.start()));
		known?.second.push(
			await page.evaluate(async () => {
				const from = performance.now();
				return (await window.placementPage.show(0.5)) - from;
			}),
		);
		if (known) known.bytes = [...fetched.values()].reduce((sum, bytes) => sum + bytes, 0);
		await close();
	});
	return Object.fromEntries(
		[...seen].map(([placement, { first: one, second, bytes }]) => [
			placement,
			{ first: spread(one), second: spread(second), extraGzipBytes: bytes },
		]),
	);
}

async function transfer(browser: Browser, origin: string, profile: ProfileName) {
	const seen = new Map(PASS_FORMS.map((form) => [form, [] as number[]]));
	let bytes: Record<string, number> = {};
	let layout = '';
	await inTurns(PASS_FORMS, async (form) => {
		const { page, busyMs, close } = await opened(browser, origin, { placement: 'nothing', profile });
		bytes = await page.evaluate(() => window.placementPage.passBytes());
		layout = await page.evaluate(() => window.placementPage.sendLayout());
		const pass = () => page.evaluate(([f, n]) => window.placementPage.pass(f, n), [form, ECHOES] as const);
		await pass();
		const before = await busyMs();
		await pass();
		seen.get(form)?.push(((await busyMs()) - before) / ECHOES);
		await close();
	});
	return {
		sendingTheLayout: layout,
		...Object.fromEntries(
			[...seen].map(([form, busy]) => [form, { bytes: bytes[form], pageMsThereAndBack: spread(busy) }]),
		),
	};
}

const CHANGES: [WorkPlacement, Waiting][] = [
	['svg', 'newest-wins'],
	['svg-one-pose', 'newest-wins'],
	['gl-page', 'newest-wins'],
	['gl-gpu-faces', 'newest-wins'],
	['svg-worker-paths', 'newest-wins'],
	['gl-worker-vertices', 'newest-wins'],
	['gl-worker-vertices', 'every-ask'],
	['gl-worker-vertices', 'restart'],
	['gl-worker', 'newest-wins'],
	['gl-worker', 'every-ask'],
	['gl-worker', 'restart'],
];

async function change(browser: Browser, origin: string, profile: ProfileName) {
	const rows = CHANGES.filter(([placement]) => PLACED.includes(placement));
	const seen = new Map(rows.map((row) => [row, { answered: [] as number[], stale: [] as number[] }]));
	await inTurns(rows, async (row) => {
		const [placement, waiting] = row;
		const { page, close } = await opened(browser, origin, { placement, profile, onePixel: usesCanvas(placement) });
		await page.evaluate(() => window.placementPage.start());
		await page.evaluate(() => window.placementPage.move(2));
		for (let time = 0; time < 5; time++) {
			const { answeredMs, stale } = await page.evaluate((w) => window.placementPage.turnRound(w), waiting);
			seen.get(row)?.answered.push(answeredMs);
			seen.get(row)?.stale.push(stale);
		}
		await close();
	});
	return Object.fromEntries(
		[...seen].map(([[placement, waiting], { answered, stale }]) => [
			`${placement} · ${waiting}`,
			{ answered: spread(answered), answeredP95: round(percentile(answered, 0.95)), stalePictures: spread(stale) },
		]),
	);
}

async function memoryOf(page: Page) {
	return page.evaluate(async () => {
		type Measured = { breakdown: { bytes: number; attribution: { scope: string }[] }[] };
		const { breakdown } = await (
			performance as unknown as { measureUserAgentSpecificMemory(): Promise<Measured> }
		).measureUserAgentSpecificMemory();
		const held = { page: 0, worker: 0, graphics: window.placementPage.graphicsBytes() };
		for (const part of breakdown)
			held[part.attribution[0]?.scope === 'DedicatedWorkerGlobalScope' ? 'worker' : 'page'] += part.bytes;
		return held;
	});
}

/** One measurement waits up to 20 seconds for a collection, and none is timed, so the pages wait together. */
async function memory(browser: Browser, origin: string, profile: ProfileName) {
	const visit = async (placement: WorkPlacement) => {
		const { page, close } = await opened(browser, origin, {
			placement,
			profile,
			unslowed: true,
		});
		await page.bringToFront();
		const idle = await memoryOf(page);
		await page.evaluate(() => window.placementPage.start());
		await page.evaluate(async (pictures) => {
			for (let time = 0; time < 5; time++)
				for (let index = 0; index <= pictures; index++) await window.placementPage.show(index / pictures);
		}, PICTURES);
		const used = await memoryOf(page);
		await page.evaluate(() => window.placementPage.dispose());
		const left = await memoryOf(page);
		await close();
		return {
			pageKb: used.page - idle.page,
			workerKb: used.worker,
			graphicsKb: used.graphics,
			leftKb: left.page + left.worker - idle.page,
		};
	};
	const rows: Rows = {};
	const runs: Awaited<ReturnType<typeof visit>>[][] = [];
	for (let run = 0; run < Math.min(3, RUNS); run++) runs.push(await Promise.all(PLACED.map(visit)));
	for (const [index, placement] of PLACED.entries()) {
		const visits = runs.map((visited) => visited[index]);
		const of = (part: keyof (typeof visits)[number]) => spread(visits.map((seen) => seen[part] / 1024));
		rows[placement] = {
			pageKb: of('pageKb'),
			workerKb: of('workerKb'),
			graphicsKb: of('graphicsKb'),
			leftKb: of('leftKb'),
		};
	}
	return rows;
}

/** `gl-page` is what the other GL placements must repeat; `webgl` and `svg` tie it to the library's own drawings. */
const MATCHES: [WorkPlacement, WorkPlacement][] = [
	['webgl', 'gl-page'],
	['gl-page', 'gl-gpu-faces'],
	['gl-page', 'gl-worker-vertices'],
	['gl-page', 'gl-worker'],
	['svg', 'svg-one-pose'],
	['svg-one-pose', 'svg-worker-paths'],
	['svg-one-pose', 'canvas-page'],
	['canvas-page', 'canvas-worker'],
];

async function pictures(browser: Browser, origin: string, profile: ProfileName) {
	const rows: Rows = {};
	const judge = await (await browser.newContext()).newPage();
	for (const dark of [false, true]) {
		const shots = new Map<WorkPlacement, string[]>();
		for (const placement of new Set(MATCHES.flat())) {
			const { page, close } = await opened(browser, origin, { placement, profile, dark, unslowed: true });
			await page.evaluate(() => window.placementPage.start());
			const taken: string[] = [];
			for (let index = 0; index <= PICTURES; index += 3) {
				await page.evaluate((t) => window.placementPage.show(t), index / PICTURES);
				await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
				taken.push((await page.locator('.frame').screenshot()).toString('base64'));
			}
			shots.set(placement, taken);
			if (placement === 'gl-worker-vertices')
				rows['worker vertices, byte by byte'] = await page.evaluate(() => window.placementPage.sameVertices());
			await close();
		}
		for (const [one, other] of MATCHES) {
			const name = `${one} against ${other}`;
			const total = (rows[name] ?? {
				moments: 0,
				pixels: 0,
				drawn: 0,
				changed: 0,
				over32: 0,
				offEdge: 0,
				largest: 0,
			}) as PictureDifference & { moments: number };
			for (const [moment, shot] of (shots.get(one) ?? []).entries()) {
				const difference = await judge.evaluate(comparePictures, [shot, shots.get(other)?.[moment] ?? ''] as [
					string,
					string,
				]);
				total.moments++;
				for (const key of ['pixels', 'drawn', 'changed', 'over32', 'offEdge'] as const) total[key] += difference[key];
				total.largest = Math.max(total.largest, difference.largest);
			}
			rows[name] = total;
		}
	}
	await judge.context().close();
	return rows;
}

const dir = await builtPage();
const server = await served(dir);
const browser = await chromium.launch({
	executablePath: CHROMIUM,
	args: GPU ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader'],
});
try {
	const facts = await opened(browser, server.origin, { placement: 'nothing', profile: 'low-phone' });
	const renderer = await facts.page.evaluate(() => window.placementPage.renderer());
	const speeds = await facts.page.evaluate(() => window.placementPage.threadSpeeds());
	await facts.close();
	const software = /swiftshader|llvmpipe|software/i.test(renderer);
	if (GPU && (software || renderer === 'no WebGL 2')) throw new Error(`no graphics processor here: ${renderer}`);
	const environment = {
		revision: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
		browser: browser.version(),
		cpu: `${cpus().length} x ${cpus()[0].model}`,
		renderer,
		/** The same loop under the low-phone slowdown: only the page is slowed by the browser. */
		slowdownReaches: { pageMs: round(speeds.page), workerMs: round(speeds.worker) },
	};
	const measured: Record<string, unknown> = {};
	for (const profile of profiles)
		for (const part of PARTS) {
			console.error(`${part} · ${profile} · ${new Date().toISOString()}`);
			const key = `${part} · ${profile}`;
			if (part === 'motion') measured[key] = await motion(browser, server.origin, profile);
			if (part === 'first') measured[key] = await first(browser, server.origin, server.fetched, profile);
			if (part === 'transfer') measured[key] = await transfer(browser, server.origin, profile);
			if (part === 'change') measured[key] = await change(browser, server.origin, profile);
			if (part === 'memory') measured[key] = await memory(browser, server.origin, profile);
			if (part === 'pictures') measured[key] = await pictures(browser, server.origin, profile);
		}
	const under = software ? 'software' : 'gpu';
	if (args.includes('--write')) {
		const kept = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
		kept[under] = { ...kept[under], environment, ...measured };
		writeFileSync(RESULTS, `${JSON.stringify(kept, null, '\t')}\n`);
	} else console.log(JSON.stringify({ [under]: { environment, ...measured } }, null, 1));
} finally {
	await browser.close();
	server.stop();
	rmSync(dir, { recursive: true, force: true });
}
