/**
 * Frame bottleneck probe: which stage of a frame keeps the adaptive spatial scenes above 16.7 ms on the simulated
 * profiles of `spatial-frame-probe.ts`, and what the same pictures cost when they are drawn another way.
 *
 *   node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part scenes --profiles low-phone --only unfold-svg [--origin http://localhost:4180]
 *   node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part drawings --profiles low-phone
 *   node --experimental-strip-types scripts/perf/frame-bottleneck-probe.ts --part pictures
 *
 * `scenes` traces the built application behind `serve-build-output.ts`; the other parts build their own page.
 * `--runs 3`, `--write` (keeps each row in frame-bottleneck/results.json). What it shows and does not: frame-bottleneck/README.md.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';
import { build } from 'vite';
import { DRAWINGS, type DrawingName } from './frame-bottleneck/drawing-page.ts';
import {
	FRAME_MARK,
	framesOf,
	MAIN_STAGES,
	missedShare,
	percentile,
	REFRESH_MS,
	TRACE_CATEGORIES,
	type TracedFrame,
	type TraceEvent,
} from './frame-bottleneck/frame-trace.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const PART = option('part') ?? 'scenes';
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'scripts/perf/frame-bottleneck/results.json');

const PROFILES = {
	desktop: { width: 1280, height: 900, pixelRatio: 1, touch: false, cpuSlowdown: 1 },
	'mid-phone': { width: 412, height: 915, pixelRatio: 2.625, touch: true, cpuSlowdown: 4 },
	'low-phone': { width: 360, height: 800, pixelRatio: 2, touch: true, cpuSlowdown: 6 },
};
type Profile = (typeof PROFILES)[keyof typeof PROFILES];
const profiles = Object.entries(PROFILES).filter(
	([name]) => !option('profiles') || option('profiles')?.split(',').includes(name),
);

type Motion = 'unfold' | 'scroll' | 'rest';
interface Scene {
	path: string;
	render: 'svg' | '3d';
	motion: Motion;
	ambient?: true;
	reducedMotion?: true;
}
const PRODUCT_BROWSER = '/showcases/3d/product-browser/heat-pump';
const NARRATIVE = '/showcases/3d/intention-to-architecture';
const SCENES: Record<string, Scene> = {
	'unfold-svg': { path: PRODUCT_BROWSER, render: 'svg', motion: 'unfold' },
	'unfold-webgl-software': { path: PRODUCT_BROWSER, render: '3d', motion: 'unfold' },
	'unfold-svg-reduced-motion': { path: PRODUCT_BROWSER, render: 'svg', motion: 'unfold', reducedMotion: true },
	'narrative-svg': { path: NARRATIVE, render: 'svg', motion: 'scroll' },
	'narrative-webgl-software': { path: NARRATIVE, render: '3d', motion: 'scroll' },
	'idle-svg': { path: PRODUCT_BROWSER, render: 'svg', motion: 'rest' },
	'idle-webgl-software': { path: PRODUCT_BROWSER, render: '3d', motion: 'rest' },
	'ambient-svg': { path: PRODUCT_BROWSER, render: 'svg', motion: 'rest', ambient: true },
};

const REST_MS = 4000;
const UNFOLDS = 3;
const SCROLLED_FRAMES = 180;
/** An unfold lasts 560 ms: these are the pictures a 60 Hz display would show of it. */
const PICTURES = Math.round(560 / REFRESH_MS);

async function profiled(browser: Browser, profile: Profile, reducedMotion = false, colorScheme?: 'dark' | 'light') {
	return browser.newContext({
		viewport: { width: profile.width, height: profile.height },
		deviceScaleFactor: profile.pixelRatio,
		hasTouch: profile.touch,
		isMobile: profile.touch,
		reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
		colorScheme,
		userAgent:
			'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
	});
}

/** Answers repeated page data from its first answer: the server renders at most 60 a minute. */
async function rememberPageData(context: BrowserContext) {
	const answers = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
	await context.route('**/__data.json*', async (route) => {
		const address = route.request().url();
		let answer = answers.get(address);
		if (!answer) {
			const response = await route.fetch();
			if (!response.ok()) throw new Error(`${response.status()} for ${address}`);
			answer = { status: response.status(), headers: response.headers(), body: await response.body() };
			answers.set(address, answer);
		}
		await route.fulfill(answer);
	});
}

const MOTIONS: Record<Motion, (page: Page) => Promise<void>> = {
	rest: (page) => page.waitForTimeout(REST_MS),
	unfold: (page) =>
		page.evaluate(async (times) => {
			const stage = document.querySelector<HTMLElement>('[data-testid="product-stage"]');
			if (!stage) throw new Error('no stage');
			const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
			const arrive = async (selector: string) => {
				const from = stage.dataset.class;
				stage.querySelector<HTMLAnchorElement>(selector)?.click();
				const until = performance.now() + 20_000;
				while (stage.dataset.class === from || stage.dataset.moving === 'true') {
					if (performance.now() > until) throw new Error(`the stage never settled after ${selector}`);
					await pause(20);
				}
				await pause(100);
			};
			for (let time = 0; time < times; time++) {
				await arrive('a[data-class="heat-pump/air-to-water"]');
				await arrive('a[data-trail="heat-pump/air-to-water"]');
			}
		}, UNFOLDS),
	scroll: (page) =>
		page.evaluate(async (frames) => {
			const narrative = document.querySelector<HTMLElement>('[data-glyph-narrative]');
			if (!narrative) throw new Error('no narrative');
			const box = narrative.getBoundingClientRect();
			const top = box.top + window.scrollY;
			const reach = box.height - window.innerHeight / 2;
			for (let frame = 0; frame <= frames; frame++) {
				window.scrollTo({ top: top + (reach * frame) / frames, behavior: 'instant' });
				await new Promise((resolve) => requestAnimationFrame(resolve));
			}
		}, SCROLLED_FRAMES),
};

async function traced(browser: Browser, page: Page, act: () => Promise<void>): Promise<TraceEvent[]> {
	await browser.startTracing(page, { categories: TRACE_CATEGORIES });
	await act();
	return JSON.parse((await browser.stopTracing()).toString()).traceEvents;
}

async function tracedScene(browser: Browser, scene: Scene, profile: Profile) {
	const context = await profiled(browser, profile, scene.reducedMotion);
	await rememberPageData(context);
	const style = encodeURIComponent(JSON.stringify({ pid: 'P0', tid: 'T1', rid: 'R1', v: 1 }));
	await context.addCookies([{ name: 'v10r_style', value: style, url: ORIGIN }]);
	await context.addInitScript(
		([render, ambient]) => {
			localStorage.setItem('product-browser-render', render);
			localStorage.setItem('product-browser-motion', ambient);
		},
		[scene.render, scene.ambient ? 'on' : 'off'],
	);
	const page = await context.newPage();
	await page.goto(ORIGIN + scene.path, { waitUntil: 'load' });
	if (scene.path === PRODUCT_BROWSER) await page.locator('[data-testid="product-stage"] .frame:not(.either)').waitFor();
	else {
		const words = scene.render === '3d' ? '3D' : 'SVG';
		await page.locator('[data-narrative-controls]').getByText(words, { exact: true }).click();
		await page.locator('[data-glyph-narrative]').scrollIntoViewIfNeeded();
	}
	const backend = scene.render === '3d' ? 'webgl' : 'svg';
	await page.locator(`:is([data-testid="product-stage"], [data-glyph-narrative])[data-backend="${backend}"]`).waitFor();
	await page.waitForTimeout(1500);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
	const busyMs = async () => {
		const { metrics } = await cdp.send('Performance.getMetrics');
		return (metrics.find(({ name }) => name === 'TaskDuration')?.value ?? 0) * 1000;
	};
	let atRest: { framesPerSecond: number; mainMsPerSecond: number } | undefined;
	if (scene.motion === 'rest') {
		// Measured without the marks below: they keep asking for frames, which a page at rest does not.
		const [busy, started, frames] = [await busyMs(), performance.now(), await framesShown(page)];
		await page.waitForTimeout(REST_MS);
		const seconds = (performance.now() - started) / 1000;
		atRest = {
			framesPerSecond: ((await framesShown(page)) - frames) / seconds,
			mainMsPerSecond: ((await busyMs()) - busy) / seconds,
		};
	} else await MOTIONS[scene.motion](page);
	await page.evaluate((mark) => {
		const each = () => {
			performance.mark(document.querySelector('[data-moving="true"]') ? mark.moving : mark.still);
			requestAnimationFrame(each);
		};
		requestAnimationFrame(each);
	}, FRAME_MARK);
	const events = await traced(browser, page, () => MOTIONS[scene.motion](page));
	await context.close();
	const frames = framesOf(events);
	return {
		frames: scene.motion === 'unfold' && !scene.reducedMotion ? frames.filter((frame) => frame.moving) : frames,
		atRest,
	};
}

/** Pictures the stage has drawn: changes of its path data or of the canvas's own count. */
async function framesShown(page: Page): Promise<number> {
	return page.evaluate(() => {
		const holder = window as unknown as { shownPictures?: number };
		if (holder.shownPictures === undefined) {
			holder.shownPictures = 0;
			const stage = document.querySelector('[data-testid="product-stage"]');
			if (stage)
				new MutationObserver(() => {
					holder.shownPictures = (holder.shownPictures ?? 0) + 1;
				}).observe(stage, { subtree: true, childList: true, attributes: true, attributeFilter: ['d', 'data-frames'] });
		}
		return holder.shownPictures;
	});
}

async function drawingPage(): Promise<{ origin: string; stop: () => void }> {
	const dir = mkdtempSync(join(tmpdir(), 'frame-bottleneck-'));
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'error',
		publicDir: false,
		plugins: [svelte({ configFile: false })],
		build: {
			outDir: dir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/frame-bottleneck/mount-page.ts'),
				output: { entryFileNames: 'page.js', assetFileNames: 'page[extname]' },
			},
		},
	});
	const html =
		'<!doctype html><html lang="en" data-palette="P0"><meta name="viewport" content="width=device-width"><title>Drawings</title><link rel="stylesheet" href="page.css"><body><script type="module" src="page.js"></script>';
	const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css' };
	const server = createServer((request, response) => {
		const file = join(dir, new URL(request.url ?? '/', 'http://localhost').pathname.slice(1));
		const type = types[extname(file)];
		if (!type) return response.writeHead(200, { 'content-type': 'text/html' }).end(html);
		if (!existsSync(file)) return response.writeHead(404).end();
		return response.writeHead(200, { 'content-type': type }).end(readFileSync(file));
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return {
		origin: `http://localhost:${(server.address() as AddressInfo).port}/`,
		stop: () => {
			server.close();
			rmSync(dir, { recursive: true });
		},
	};
}

async function openedDrawing(context: BrowserContext, origin: string, drawing: DrawingName, dark = false) {
	const page = await context.newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	await page.goto(`${origin}?drawing=${drawing}${dark ? '&dark' : ''}`);
	await page.waitForFunction(() => window.drawingPage !== undefined);
	await page.evaluate(() => window.drawingPage.show(0));
	return page;
}

async function tracedDrawing(
	browser: Browser,
	origin: string,
	drawing: DrawingName,
	profile: Profile,
	pictures: number,
) {
	const context = await profiled(browser, profile);
	const page = await openedDrawing(context, origin, drawing);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
	const times = pictures === 1 ? 20 : 2;
	const act = () => page.evaluate(([count, cycles]) => window.drawingPage.unfold(count, cycles), [pictures, times]);
	await act();
	const events = await traced(browser, page, act);
	await context.close();
	return { frames: framesOf(events).filter((frame) => frame.moving), atRest: undefined };
}

type Run = Awaited<ReturnType<typeof tracedScene>>;
const round = (value: number) => Math.round(value * 10) / 10;

function summary(runs: Run[]) {
	const frames = runs.flatMap((run) => run.frames);
	const of = (pick: (frame: TracedFrame) => number, share: number) => round(percentile(frames.map(pick), share));
	const medians = runs.map((run) =>
		percentile(
			run.frames.map((frame) => frame.mainTotal),
			0.5,
		),
	);
	const mean = (pick: (frame: TracedFrame) => number) =>
		round(frames.reduce((sum, frame) => sum + pick(frame), 0) / Math.max(1, frames.length));
	const rests = runs.flatMap((run) => (run.atRest ? [run.atRest] : []));
	return {
		frames: frames.length,
		mainP50: of((frame) => frame.mainTotal, 0.5),
		mainP50PerRun: [round(Math.min(...medians)), round(Math.max(...medians))],
		mainP95: of((frame) => frame.mainTotal, 0.95),
		overTarget: round(
			(100 * frames.filter((frame) => frame.mainTotal > REFRESH_MS).length) / Math.max(1, frames.length),
		),
		intervalP50: of((frame) => frame.interval, 0.5),
		intervalP95: of((frame) => frame.interval, 0.95),
		refreshesMissed: round(100 * missedShare(frames.map((frame) => frame.interval))),
		stageP50: Object.fromEntries(MAIN_STAGES.map((stage) => [stage, of((frame) => frame.main[stage], 0.5)])),
		stageP95: Object.fromEntries(MAIN_STAGES.map((stage) => [stage, of((frame) => frame.main[stage], 0.95)])),
		elsewhereMean: {
			raster: mean((frame) => frame.raster),
			display: mean((frame) => frame.display),
			gpuCommands: mean((frame) => frame.gpuCommands),
		},
		...(rests.length > 0
			? {
					atRest: {
						picturesPerSecond: round(
							percentile(
								rests.map((rest) => rest.framesPerSecond),
								0.5,
							),
						),
						mainMsPerSecond: round(
							percentile(
								rests.map((rest) => rest.mainMsPerSecond),
								0.5,
							),
						),
					},
				}
			: {}),
	};
}

/** The same picture by two drawings, compared in a page: how many pixels differ, and by how much. */
async function comparedPictures(browser: Browser, origin: string, profile: Profile, dark: boolean) {
	const context = await profiled(browser, profile);
	const svg = await openedDrawing(context, origin, 'svg', dark);
	const canvas = await openedDrawing(context, origin, 'canvas-2d', dark);
	const scratch = await context.newPage();
	const seen = { pictures: 0, pixels: 0, drawn: 0, anyDifference: 0, over8: 0, over32: 0, offEdge: 0, largest: 0 };
	for (let index = 0; index <= PICTURES; index += 3) {
		const shots: string[] = [];
		for (const page of [svg, canvas]) {
			await page.bringToFront();
			await page.evaluate((t) => window.drawingPage.show(t), index / PICTURES);
			shots.push((await page.locator('.frame').screenshot()).toString('base64'));
		}
		const difference = await scratch.evaluate(async (pictures) => {
			const [a, b] = await Promise.all(
				pictures.map(async (picture) => {
					const image = new Image();
					image.src = `data:image/png;base64,${picture}`;
					await image.decode();
					const board = new OffscreenCanvas(image.width, image.height);
					const context = board.getContext('2d') as OffscreenCanvasRenderingContext2D;
					context.drawImage(image, 0, 0);
					return context.getImageData(0, 0, image.width, image.height);
				}),
			);
			// An edge smoothed differently stays between the colours around it; a shape moved or recoloured does not.
			const outsideNeighbours = (one: ImageData, other: ImageData, at: number) => {
				const x = (at / 4) % one.width;
				const y = Math.floor(at / 4 / one.width);
				return [0, 1, 2].some((channel) => {
					let [low, high] = [255, 0];
					for (let dy = -1; dy <= 1; dy++)
						for (let dx = -1; dx <= 1; dx++) {
							const column = Math.min(one.width - 1, Math.max(0, x + dx));
							const row = Math.min(one.height - 1, Math.max(0, y + dy));
							const value = other.data[(row * one.width + column) * 4 + channel];
							low = Math.min(low, value);
							high = Math.max(high, value);
						}
					return one.data[at + channel] < low - 32 || one.data[at + channel] > high + 32;
				});
			};
			if (a.width !== b.width || a.height !== b.height) throw new Error('the pictures differ in size');
			const found = {
				pixels: a.width * a.height,
				drawn: 0,
				anyDifference: 0,
				over8: 0,
				over32: 0,
				offEdge: 0,
				largest: 0,
			};
			for (let at = 0; at < a.data.length; at += 4) {
				const apart = Math.max(...[0, 1, 2].map((channel) => Math.abs(a.data[at + channel] - b.data[at + channel])));
				if ([0, 1, 2].some((channel) => a.data[at + channel] !== a.data[channel])) found.drawn++;
				if (apart > 0) found.anyDifference++;
				if (apart > 8) found.over8++;
				if (apart > 32) {
					found.over32++;
					if (outsideNeighbours(a, b, at)) found.offEdge++;
				}
				found.largest = Math.max(found.largest, apart);
			}
			return found;
		}, shots);
		seen.pictures++;
		for (const key of ['pixels', 'drawn', 'anyDifference', 'over8', 'over32', 'offEdge'] as const)
			seen[key] += difference[key];
		seen.largest = Math.max(seen.largest, difference.largest);
	}
	await context.close();
	return seen;
}

const report: Record<string, unknown> = {};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const fixture = PART === 'scenes' ? undefined : await drawingPage();
try {
	for (const [profileName, profile] of profiles) {
		if (PART === 'scenes')
			for (const [name, scene] of Object.entries(SCENES)) {
				if (ONLY && !ONLY.includes(name)) continue;
				const runs: Run[] = [];
				for (let run = 0; run < RUNS; run++) runs.push(await tracedScene(browser, scene, profile));
				report[`scene · ${name} · ${profileName}`] = summary(runs);
			}
		if (PART === 'drawings' && fixture)
			for (const [motion, pictures] of [
				['unfold', PICTURES],
				['swap', 1],
			] as const) {
				const asked = DRAWINGS.filter((drawing) => !ONLY || ONLY.includes(drawing));
				const runs = new Map(asked.map((drawing) => [drawing, [] as Run[]]));
				for (let run = 0; run < RUNS; run++)
					for (const drawing of run % 2 ? [...asked].reverse() : asked)
						runs.get(drawing)?.push(await tracedDrawing(browser, fixture.origin, drawing, profile, pictures));
				for (const [drawing, measured] of runs)
					report[`drawing · ${drawing} · ${motion} · ${profileName}`] = summary(measured);
			}
		if (PART === 'pictures' && fixture)
			for (const theme of ['light', 'dark'])
				report[`pictures · ${theme} · ${profileName}`] = await comparedPictures(
					browser,
					fixture.origin,
					profile,
					theme === 'dark',
				);
	}
} finally {
	await browser.close();
	fixture?.stop();
}

if (args.includes('--write')) {
	const kept = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
	writeFileSync(RESULTS, `${JSON.stringify({ ...kept, ...report }, null, '\t')}\n`);
}
console.log(JSON.stringify(report));
