/**
 * Motion work probe: what one picture of a moving glyph stage costs in this tree and in another one, drawn by each
 * tree's own SVG component from the same list of moments, and whether the two draw the same pictures.
 *
 *   git worktree add ../before c0650ae && ln -s "$PWD/node_modules" ../before/node_modules
 *   node --experimental-strip-types scripts/perf/motion-work-probe.ts --against ../before --profiles low-phone --runs 8
 *   node --experimental-strip-types scripts/perf/motion-work-probe.ts --against ../before --only allocations,pictures
 *
 * `--motions unfold,ambient,narrative`, `--write` (keeps each row in motion-work/results.json). It builds its own pages
 * and needs no server. What it shows and does not: motion-work/README.md.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, chromium } from 'playwright';
import { build } from 'vite';
import {
	framesOf,
	MAIN_STAGES,
	missedShare,
	percentile,
	REFRESH_MS,
	TRACE_CATEGORIES,
	type TracedFrame,
} from './frame-bottleneck/frame-trace.ts';
import { MOTIONS, type MotionName } from './motion-work/motion-page.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const AGAINST = option('against');
if (!AGAINST) throw new Error('--against <folder of another checkout> is required');
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',') ?? ['frames', 'allocations', 'pictures'];
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'scripts/perf/motion-work/results.json');
const SIDES = { before: resolve(AGAINST), after: ROOT };
type Side = keyof typeof SIDES;
const SIDE_NAMES: Side[] = ['before', 'after'];

/** The profiles of spatial-frame-probe.ts. */
const PROFILES = {
	desktop: { width: 1280, height: 900, pixelRatio: 1, cpuSlowdown: 1 },
	'mid-phone': { width: 412, height: 915, pixelRatio: 2.625, cpuSlowdown: 4 },
	'low-phone': { width: 360, height: 800, pixelRatio: 2, cpuSlowdown: 6 },
};
type ProfileName = keyof typeof PROFILES;
const profiles = (option('profiles')?.split(',') ?? Object.keys(PROFILES)) as ProfileName[];
const motions = (option('motions')?.split(',') ?? MOTIONS) as MotionName[];

/** An unfold lasts 560 ms; a round of ambient motion 5.4 s, sampled here at a third of its pictures. */
const PICTURES: Record<MotionName, number> = { unfold: 34, ambient: 54, narrative: 60 };
const COMPARED = 12;
/** A channel this far off is a visible change of colour, not a rounding of antialiasing. */
const CHANGED = 32;

async function builtPages(): Promise<{ originOf: Record<Side, string>; stop: () => void }> {
	const dir = mkdtempSync(join(tmpdir(), 'motion-work-'));
	for (const side of SIDE_NAMES)
		await build({
			configFile: false,
			root: ROOT,
			base: `/${side}/`,
			logLevel: 'error',
			publicDir: false,
			resolve: { alias: { '#lib': join(SIDES[side], 'src/lib') } },
			plugins: [svelte({ configFile: false })],
			build: {
				outDir: join(dir, side),
				emptyOutDir: true,
				modulePreload: false,
				rollupOptions: {
					input: join(ROOT, 'scripts/perf/motion-work/mount-page.ts'),
					output: { entryFileNames: 'page.js', assetFileNames: 'page[extname]' },
				},
			},
		});
	const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css' };
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const type = types[extname(path)];
		if (!type)
			return response
				.writeHead(200, { 'content-type': 'text/html' })
				.end(
					'<!doctype html><html lang="en" data-palette="P0"><meta name="viewport" content="width=device-width"><title>Motion</title><link rel="stylesheet" href="page.css"><body><script type="module" src="page.js"></script>',
				);
		const file = join(dir, path);
		if (!existsSync(file)) return response.writeHead(404).end();
		return response.writeHead(200, { 'content-type': type }).end(readFileSync(file));
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
	return {
		originOf: { before: `${origin}/before/`, after: `${origin}/after/` },
		stop: () => {
			server.close();
			rmSync(dir, { recursive: true });
		},
	};
}

async function opened(browser: Browser, origin: string, motion: MotionName, profileName: ProfileName, dark = false) {
	const profile = PROFILES[profileName];
	const context = await browser.newContext({
		viewport: { width: profile.width, height: profile.height },
		deviceScaleFactor: profile.pixelRatio,
		isMobile: profileName !== 'desktop',
	});
	const page = await context.newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	await page.goto(`${origin}?motion=${motion}${dark ? '&dark' : ''}`);
	await page.waitForFunction(() => window.motionPage !== undefined);
	return { context, page, cdp: await context.newCDPSession(page) };
}

async function tracedRun(browser: Browser, origin: string, motion: MotionName, profileName: ProfileName) {
	const { context, page, cdp } = await opened(browser, origin, motion, profileName);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILES[profileName].cpuSlowdown });
	const play = () => page.evaluate((pictures) => window.motionPage.play(pictures), PICTURES[motion]);
	// Once unmeasured, so that both sides find their code compiled.
	await play();
	await browser.startTracing(page, { categories: TRACE_CATEGORIES });
	await play();
	const frames = framesOf(JSON.parse((await browser.stopTracing()).toString()).traceEvents);
	await context.close();
	return frames.filter((frame) => frame.moving);
}

async function allocations(browser: Browser, origin: string, motion: MotionName) {
	const { context, page, cdp } = await opened(browser, origin, motion, 'low-phone');
	const play = () => page.evaluate((pictures) => window.motionPage.play(pictures), PICTURES[motion]);
	await cdp.send('Performance.enable');
	const held = async () => {
		for (let pass = 0; pass < 3; pass++) await cdp.send('HeapProfiler.collectGarbage');
		const { metrics } = await cdp.send('Performance.getMetrics');
		const of = (name: string) => metrics.find((metric) => metric.name === name)?.value ?? 0;
		return { heapKb: Math.round(of('JSHeapUsedSize') / 1000), nodes: of('Nodes') };
	};
	await play();
	const first = await held();
	for (let pass = 0; pass < 5; pass++) await play();
	const last = await held();
	await cdp.send('HeapProfiler.startSampling', {
		samplingInterval: 4096,
		includeObjectsCollectedByMajorGC: true,
		includeObjectsCollectedByMinorGC: true,
	});
	await play();
	const { profile } = await cdp.send('HeapProfiler.stopSampling');
	const writes = await page.evaluate(async (pictures) => {
		const seen: Record<string, number> = {};
		const count = (records: MutationRecord[]) => {
			for (const { type, attributeName, addedNodes, removedNodes } of records)
				if (type === 'attributes') seen[attributeName ?? ''] = (seen[attributeName ?? ''] ?? 0) + 1;
				else
					for (const node of [...addedNodes, ...removedNodes])
						if (node instanceof Element)
							seen['elements added or removed'] = (seen['elements added or removed'] ?? 0) + 1;
		};
		const observer = new MutationObserver(count);
		observer.observe(document.querySelector('svg') as Element, { subtree: true, childList: true, attributes: true });
		await window.motionPage.play(pictures);
		count(observer.takeRecords());
		observer.disconnect();
		return seen;
	}, PICTURES[motion]);
	await context.close();
	const pictures = 2 * PICTURES[motion];
	const allocated = profile.samples.reduce((sum, sample) => sum + sample.size, 0);
	return {
		allocatedKbPerPicture: Math.round(allocated / pictures / 1000),
		heapKb: [first.heapKb, last.heapKb],
		nodes: [first.nodes, last.nodes],
		writesPerPicture: Object.fromEntries(
			Object.entries(writes).map(([name, count]) => [name, Math.round((10 * count) / pictures) / 10]),
		),
	};
}

/** The same moments drawn by both sides, compared pixel by pixel in a page. */
async function pictures(browser: Browser, originOf: Record<Side, string>, motion: MotionName, name: ProfileName) {
	const total = { pictures: 0, drawn: 0, anyDifference: 0, changed: 0, offEdge: 0, largest: 0 };
	for (const dark of [false, true]) {
		const [before, after] = await Promise.all(
			SIDE_NAMES.map((side) => opened(browser, originOf[side], motion, name, dark)),
		);
		const scratch = await browser.newPage();
		for (let index = 0; index <= COMPARED; index++) {
			const shots: string[] = [];
			for (const { page } of [before, after]) {
				await page.evaluate((t) => window.motionPage.show(t), index / COMPARED);
				shots.push((await page.locator('.frame').screenshot()).toString('base64'));
			}
			const found = await scratch.evaluate(
				async ([first, second, threshold]) => {
					const read = async (data: string) => {
						const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
						const board = new OffscreenCanvas(image.width, image.height);
						const context = board.getContext('2d') as OffscreenCanvasRenderingContext2D;
						context.drawImage(image, 0, 0);
						return context.getImageData(0, 0, image.width, image.height);
					};
					const [one, two] = [await read(first), await read(second)];
					if (one.width !== two.width || one.height !== two.height) throw new Error('pictures differ in size');
					// An edge smoothed differently stays between the colours around it; a shape moved or recoloured does not.
					const outsideNeighbours = (at: number) => {
						const x = (at / 4) % one.width;
						const y = Math.floor(at / 4 / one.width);
						return [0, 1, 2].some((channel) => {
							let [low, high] = [255, 0];
							for (let dy = -1; dy <= 1; dy++)
								for (let dx = -1; dx <= 1; dx++) {
									const column = Math.min(one.width - 1, Math.max(0, x + dx));
									const row = Math.min(one.height - 1, Math.max(0, y + dy));
									const value = one.data[(row * one.width + column) * 4 + channel];
									low = Math.min(low, value);
									high = Math.max(high, value);
								}
							return two.data[at + channel] < low - threshold || two.data[at + channel] > high + threshold;
						});
					};
					const seen = { drawn: 0, anyDifference: 0, changed: 0, offEdge: 0, largest: 0 };
					for (let at = 0; at < one.data.length; at += 4) {
						const channels = [0, 1, 2];
						const apart = Math.max(...channels.map((c) => Math.abs(one.data[at + c] - two.data[at + c])));
						if (channels.some((c) => one.data[at + c] !== one.data[c])) seen.drawn++;
						if (apart > 0) seen.anyDifference++;
						if (apart > threshold) {
							seen.changed++;
							if (outsideNeighbours(at)) seen.offEdge++;
						}
						seen.largest = Math.max(seen.largest, apart);
					}
					return seen;
				},
				[shots[0], shots[1], CHANGED] as const,
			);
			total.pictures++;
			for (const key of ['drawn', 'anyDifference', 'changed', 'offEdge'] as const) total[key] += found[key];
			total.largest = Math.max(total.largest, found.largest);
		}
		await Promise.all([before.context.close(), after.context.close(), scratch.close()]);
	}
	return total;
}

const round = (value: number) => Math.round(value * 10) / 10;

function summary(runs: TracedFrame[][]) {
	const frames = runs.flat();
	const main = (run: readonly TracedFrame[]) => run.map((frame) => frame.mainTotal);
	const medians = runs.map((run) => percentile(main(run), 0.5));
	const p50 = (pick: (frame: TracedFrame) => number) => round(percentile(frames.map(pick), 0.5));
	return {
		frames: frames.length,
		p50: round(percentile(main(frames), 0.5)),
		p50PerRun: [round(Math.min(...medians)), round(Math.max(...medians))],
		p95: round(percentile(main(frames), 0.95)),
		overTarget: round((100 * main(frames).filter((ms) => ms > REFRESH_MS).length) / Math.max(1, frames.length)),
		refreshesMissed: round(100 * missedShare(frames.map((frame) => frame.interval))),
		stageP50: Object.fromEntries(MAIN_STAGES.map((stage) => [stage, p50((frame) => frame.main[stage])])),
		rasterP50: p50((frame) => frame.raster),
	};
}

const report: Record<string, unknown> = {};
const { originOf, stop } = await builtPages();
const browser = await chromium.launch({ executablePath: CHROMIUM });
try {
	for (const motion of motions) {
		if (ONLY.includes('frames'))
			for (const profile of profiles) {
				const runs: Record<Side, TracedFrame[][]> = { before: [], after: [] };
				for (let run = 0; run < RUNS; run++)
					for (const side of run % 2 ? SIDE_NAMES.toReversed() : SIDE_NAMES)
						runs[side].push(await tracedRun(browser, originOf[side], motion, profile));
				for (const side of SIDE_NAMES) report[`frames · ${motion} · ${profile} · ${side}`] = summary(runs[side]);
			}
		if (ONLY.includes('allocations'))
			for (const side of SIDE_NAMES)
				report[`allocations · ${motion} · ${side}`] = await allocations(browser, originOf[side], motion);
		if (ONLY.includes('pictures'))
			for (const profile of profiles)
				report[`pictures · ${motion} · ${profile}`] = await pictures(browser, originOf, motion, profile);
	}
} finally {
	await browser.close();
	stop();
}

if (args.includes('--write')) {
	const kept = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
	writeFileSync(RESULTS, `${JSON.stringify({ ...kept, ...report }, null, '\t')}\n`);
}
for (const [name, row] of Object.entries(report)) console.log(name, JSON.stringify(row));
