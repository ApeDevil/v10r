/**
 * Adaptive geometry probe: the scenes of `spatial-frame.md` with every cylinder drawn in full, and drawn
 * with as many sides as its size in the picture needs. Main-thread time per frame, script allocations,
 * live heap, nodes and changed pixels, through the product's own SVG and WebGL components.
 *
 *   node --experimental-strip-types scripts/perf/adaptive-geometry-probe.ts [--runs 3] [--views low-phone] [--backends svg] [--scenes unfold] [--arms full,adaptive-held] [--only frames,memory,pixels] [--shots <folder>] [--json]
 *
 * It builds its own page and needs no server. What it can and cannot show: adaptive-geometry/README.md.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, chromium } from 'playwright';
import { build } from 'vite';
import { ARMS, type Arm, SCENE_NAMES, type SceneName, VIEWS, type ViewName } from './adaptive-geometry/scenes.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const SHOTS = option('shots');
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',') ?? ['frames', 'memory', 'pixels'];
const VIEW_NAMES = (option('views')?.split(',') ?? Object.keys(VIEWS)) as ViewName[];
const BACKENDS = (option('backends')?.split(',') ?? ['svg', 'webgl']) as Backend[];
const SCENES = (option('scenes')?.split(',') ?? SCENE_NAMES) as SceneName[];
const DRAWN = (option('arms')?.split(',') ?? ARMS) as Arm[];
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const FRAME_MS = 1000 / 60;
const SWAPS = 20;
const MORE_PASSES = 5;
/** A channel this far off is a visible change of colour, not a rounding of antialiasing. */
const CHANGED = 16;

type Backend = 'svg' | 'webgl';
/** The profiles of spatial-frame-probe.ts. */
const DEVICES: Record<ViewName, { viewport: { width: number; height: number }; pixelRatio: number; slowdown: number }> =
	{
		desktop: { viewport: { width: 1280, height: 900 }, pixelRatio: 1, slowdown: 1 },
		'mid-phone': { viewport: { width: 412, height: 915 }, pixelRatio: 2.625, slowdown: 4 },
		'low-phone': { viewport: { width: 360, height: 800 }, pixelRatio: 2, slowdown: 6 },
	};

/** The rules of `app.css` that name the glyph colours, and the page's own surface. */
function glyphStyles(): string {
	const css = readFileSync(join(ROOT, 'src/app.css'), 'utf8');
	const day = [...css.matchAll(/^\t(--(?:glyph-[\w-]+|color-bg):[^;]+;)/gm)].map(([, rule]) => rule);
	const known = new Set<string>();
	const first = day.filter((rule) => {
		const name = rule.slice(0, rule.indexOf(':'));
		if (known.has(name)) return false;
		known.add(name);
		return true;
	});
	return `:root{${first.join('')}}body{margin:8px;background:var(--color-bg)}`;
}

async function builtPage(): Promise<string> {
	const outDir = mkdtempSync(join(tmpdir(), 'adaptive-geometry-'));
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'warn',
		publicDir: false,
		plugins: [svelte({ configFile: false })],
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			chunkSizeWarningLimit: 2000,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/adaptive-geometry/mount-page.ts'),
				output: { entryFileNames: 'page.js', assetFileNames: 'page[extname]' },
			},
		},
	});
	writeFileSync(
		join(outDir, 'index.html'),
		`<!doctype html><html lang="en"><title>Geometry</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="page.css"><style>${glyphStyles()}</style><body><script type="module" src="page.js"></script>`,
	);
	return outDir;
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function served(dir: string) {
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const file = path === '/' ? 'index.html' : path.slice(1);
		try {
			const body = readFileSync(join(dir, file));
			response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body);
		} catch {
			response.writeHead(404).end();
		}
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return { origin: `http://localhost:${(server.address() as AddressInfo).port}/`, stop: () => server.close() };
}

interface Case {
	scene: SceneName;
	view: ViewName;
	backend: Backend;
	arm: Arm;
}

async function opened(browser: Browser, origin: string, { scene, view, backend, arm }: Case) {
	const { viewport, pixelRatio, slowdown } = DEVICES[view];
	const context = await browser.newContext({ viewport, deviceScaleFactor: pixelRatio });
	const page = await context.newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await page.goto(`${origin}?${new URLSearchParams({ scene, view, backend, arm })}`);
	await page.waitForFunction(() => window.geometryPage !== undefined);
	await page.evaluate(() => window.geometryPage.show(0));
	return { context, page, cdp, slowdown };
}

async function frames(browser: Browser, origin: string, one: Case) {
	const { context, page, cdp, slowdown } = await opened(browser, origin, one);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
	// Once unmeasured, so that every arm finds its code compiled.
	await page.evaluate(() => window.geometryPage.motion());
	const motion = await page.evaluate(() => window.geometryPage.motion());
	const swaps = await page.evaluate((times) => window.geometryPage.swaps(times), SWAPS);
	await context.close();
	return { motion, swaps };
}

async function memory(browser: Browser, origin: string, one: Case) {
	const { context, page, cdp } = await opened(browser, origin, one);
	await page.evaluate(() => window.geometryPage.motion());
	const held = async () => {
		for (let pass = 0; pass < 3; pass++) await cdp.send('HeapProfiler.collectGarbage');
		const { metrics } = await cdp.send('Performance.getMetrics');
		const of = (name: string) => metrics.find((metric) => metric.name === name)?.value ?? 0;
		return { heapKb: Math.round(of('JSHeapUsedSize') / 1000), nodes: of('Nodes') };
	};
	const first = await held();
	for (let pass = 0; pass < MORE_PASSES; pass++) await page.evaluate(() => window.geometryPage.motion());
	const last = await held();
	await cdp.send('HeapProfiler.startSampling', {
		samplingInterval: 4096,
		includeObjectsCollectedByMajorGC: true,
		includeObjectsCollectedByMinorGC: true,
	});
	const count = (await page.evaluate(() => window.geometryPage.motion())).length;
	const { profile } = await cdp.send('HeapProfiler.stopSampling');
	const allocated = profile.samples.reduce((sum, sample) => sum + sample.size, 0);
	const buffers = await page.evaluate(() => document.querySelector('canvas')?.dataset.buffers);
	await context.close();
	return {
		'heap KB, first': first.heapKb,
		'heap KB, last': last.heapKb,
		nodes: `${first.nodes} → ${last.nodes}`,
		'allocated KB a frame': Math.round(allocated / count / 1000),
		...(buffers ? { buffers } : {}),
	};
}

async function pictures(browser: Browser, origin: string, one: Case, moments: readonly number[]) {
	const { context, page } = await opened(browser, origin, one);
	const shots: string[] = [];
	for (const moment of moments) {
		await page.evaluate((at) => window.geometryPage.show(at), moment);
		shots.push((await page.locator('[data-picture]').screenshot()).toString('base64'));
	}
	await context.close();
	return shots;
}

/** Channels compared in the browser, which can already read a PNG. */
async function difference(browser: Browser, a: string, b: string) {
	const page = await browser.newPage();
	const result = await page.evaluate(
		async ([first, second, threshold]) => {
			const read = async (data: string) => {
				const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
				const canvas = new OffscreenCanvas(image.width, image.height);
				const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
				context.drawImage(image, 0, 0);
				return context.getImageData(0, 0, image.width, image.height);
			};
			const [one, two] = [await read(first), await read(second)];
			if (one.width !== two.width || one.height !== two.height) throw new Error('pictures differ in size');
			let changed = 0;
			let drawn = 0;
			let most = 0;
			for (let at = 0; at < one.data.length; at += 4) {
				let off = 0;
				let ink = false;
				for (let channel = 0; channel < 3; channel++) {
					off = Math.max(off, Math.abs(one.data[at + channel] - two.data[at + channel]));
					if (one.data[at + channel] !== one.data[channel]) ink = true;
				}
				if (ink) drawn++;
				if (off > threshold) changed++;
				most = Math.max(most, off);
			}
			return { changed, drawn, most };
		},
		[a, b, CHANGED] as const,
	);
	await page.close();
	return result;
}

const at = (values: readonly number[], share: number) => {
	const sorted = values.toSorted((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
};
const round = (value: number) => Math.round(value * 10) / 10;

function spread(runs: number[][]) {
	const all = runs.flat();
	const medians = runs.map((run) => at(run, 0.5));
	return {
		p50: round(at(all, 0.5)),
		'p50 per run': `${round(Math.min(...medians))}–${round(Math.max(...medians))}`,
		p95: round(at(all, 0.95)),
		'over 16.7': `${round((100 * all.filter((busy) => busy > FRAME_MS).length) / all.length)} %`,
	};
}

const dir = await builtPage();
const { origin, stop } = await served(dir);
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const report: Record<string, Record<string, unknown>> = { motion: {}, swaps: {}, memory: {}, pixels: {} };
try {
	for (const view of VIEW_NAMES)
		for (const scene of SCENES)
			for (const backend of BACKENDS) {
				const label = (arm: Arm) => `${scene} · ${view} · ${backend} · ${arm}`;
				if (ONLY.includes('frames')) {
					const runs = new Map(DRAWN.map((arm) => [arm, { motion: [] as number[][], swaps: [] as number[][] }]));
					for (let run = 0; run < RUNS; run++)
						for (const arm of run % 2 ? DRAWN.toReversed() : DRAWN) {
							const taken = await frames(browser, origin, { scene, view, backend, arm });
							runs.get(arm)?.motion.push(taken.motion);
							runs.get(arm)?.swaps.push(taken.swaps);
						}
					for (const [arm, { motion, swaps }] of runs) {
						report.motion[label(arm)] = spread(motion);
						report.swaps[label(arm)] = spread(swaps);
					}
				}
				if (ONLY.includes('memory'))
					for (const arm of DRAWN)
						report.memory[label(arm)] = await memory(browser, origin, { scene, view, backend, arm });
				if (ONLY.includes('pixels')) {
					const moments = [0, 0.25, 0.5, 0.75, 1];
					const full = await pictures(browser, origin, { scene, view, backend, arm: 'full' }, moments);
					for (const arm of DRAWN) {
						const drawn = await pictures(browser, origin, { scene, view, backend, arm }, moments);
						const found = await Promise.all(drawn.map((shot, index) => difference(browser, full[index], shot)));
						const sum = (of: 'changed' | 'drawn') => found.reduce((total, one) => total + one[of], 0);
						if (SHOTS)
							for (const [index, shot] of drawn.entries())
								writeFileSync(
									join(SHOTS, `${scene}-${view}-${backend}-${arm}-${index}.png`),
									Buffer.from(shot, 'base64'),
								);
						report.pixels[label(arm)] = {
							'changed, of drawn': `${Math.round((10_000 * sum('changed')) / sum('drawn')) / 100} %`,
							'largest channel step': Math.max(...found.map((one) => one.most)),
						};
					}
				}
			}
} finally {
	await browser.close();
	stop();
	rmSync(dir, { recursive: true });
}

if (args.includes('--json')) console.log(JSON.stringify(report, null, '\t'));
else
	for (const [name, rows] of Object.entries(report))
		if (Object.keys(rows).length > 0) {
			console.log(name);
			console.table(rows);
		}
