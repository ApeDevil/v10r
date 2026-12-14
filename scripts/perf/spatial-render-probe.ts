/**
 * Spatial render probe: what the 3D showcases cost the browser once they are on screen, phase by
 * phase, read from a production build served by `serve-build-output.ts`.
 *
 * Each case loads one experience in a fresh context and records cold bytes, the work of the load,
 * then per-second CPU task and script time, animation frames, WebGL draw calls and uploaded bytes,
 * style recalculations and heap while idle, during interaction, at rest again, scrolled off screen,
 * with the page reported hidden, and with the window minimized; then the bytes of a reload. Every
 * case runs with and without reduced motion; "left" is the five seconds after a client-side
 * navigation away, where any frame is an orphan loop. Frames, draws and uploads are counted by wrapping
 * `requestAnimationFrame` and the WebGL calls before the page's own scripts run.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/spatial-render-probe.ts [--origin http://localhost:4180] [--runs 3] [--only static-scene] [--json]
 *
 * Serve with `.env.placeholder`, `VERCEL=1` and `VERCEL_ENV=production`. Headless Chromium draws
 * WebGL with SwiftShader: every WebGL millisecond here is software rendering, not GPU time, and the
 * product browser's automatic choice declines it, so its WebGL case asks for 3D explicitly. The
 * build server sends no cache headers or compression, so reload bytes are an upper bound and the
 * transfer equals the decoded size. "Hidden" redefines `document.hidden` and fires
 * `visibilitychange`: it shows what the page itself stops, not what the browser throttles.
 * `--equivalence` instead prints a hash of each demand-rendered canvas at rest, orbited, zoomed,
 * resized and (customizer) after a preset, scrolled into view, with reduced motion, one fixed
 * style and a neutral page background, to compare two builds picture for picture;
 * `--pictures <dir>` also writes each picture there.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { type Browser, type CDPSession, chromium, type Page } from 'playwright';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',');
const PICTURES = option('pictures');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const USER_AGENT =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

interface Experience {
	path: string;
	stage: string;
	render?: 'svg' | '3d';
	interaction: 'orbit' | 'navigate';
}

const EXPERIENCES: Record<string, Experience> = {
	'static-scene': { path: '/showcases/3d/static-scene', stage: 'canvas', interaction: 'orbit' },
	'scene-cards': { path: '/showcases/3d', stage: 'canvas', interaction: 'orbit' },
	'viewer-still-model': { path: '/showcases/3d/damaged-helmet', stage: 'canvas', interaction: 'orbit' },
	'viewer-animated-model': { path: '/showcases/3d/fox', stage: 'canvas', interaction: 'orbit' },
	customizer: { path: '/showcases/3d/customize/glam-velvet-sofa', stage: 'canvas', interaction: 'orbit' },
	compose: { path: '/showcases/3d/compose', stage: 'canvas', interaction: 'orbit' },
	produce: { path: '/showcases/3d/produce', stage: 'canvas', interaction: 'orbit' },
	'animated-scene': { path: '/showcases/3d/animated-scene', stage: 'canvas', interaction: 'orbit' },
	narrative: { path: '/showcases/3d/intention-to-architecture', stage: 'canvas', interaction: 'orbit' },
	'browser-svg': {
		path: '/showcases/3d/product-browser/heat-pump',
		stage: '[data-testid="product-stage"]',
		render: 'svg',
		interaction: 'navigate',
	},
	'browser-webgl-software': {
		path: '/showcases/3d/product-browser/heat-pump',
		stage: '[data-testid="product-stage"]',
		render: '3d',
		interaction: 'navigate',
	},
};

interface Counters {
	raf: number;
	draws: number;
	uploads: number;
	uploadBytes: number;
}

declare global {
	interface Window {
		spatialProbe: Counters;
	}
}

function instrument() {
	const counters: Counters = { raf: 0, draws: 0, uploads: 0, uploadBytes: 0 };
	window.spatialProbe = counters;
	const request = window.requestAnimationFrame.bind(window);
	window.requestAnimationFrame = (callback) =>
		request((time) => {
			counters.raf++;
			callback(time);
		});
	const DRAWS = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'];
	const UPLOADS = [
		'bufferData',
		'bufferSubData',
		'texImage2D',
		'texSubImage2D',
		'texStorage2D',
		'compressedTexImage2D',
	];
	for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
		const prototype = context?.prototype as unknown as Record<string, (...values: unknown[]) => unknown>;
		if (!prototype) continue;
		for (const name of [...DRAWS, ...UPLOADS]) {
			const own = prototype[name];
			if (!own) continue;
			const upload = UPLOADS.includes(name);
			prototype[name] = function (this: unknown, ...values: unknown[]) {
				if (!upload) counters.draws++;
				else {
					counters.uploads++;
					for (const value of values)
						if (value && typeof (value as ArrayBufferView).byteLength === 'number')
							counters.uploadBytes += (value as ArrayBufferView).byteLength;
				}
				return own.apply(this, values);
			};
		}
	}
}

const METRICS = ['TaskDuration', 'ScriptDuration', 'LayoutCount', 'RecalcStyleCount', 'JSHeapUsedSize'] as const;
type Reading = Record<(typeof METRICS)[number], number> & Counters & { at: number };

async function read(page: Page, cdp: CDPSession): Promise<Reading> {
	const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
	const values = Object.fromEntries(metrics.map((metric) => [metric.name, metric.value]));
	const counters = await page.evaluate(() => ({ ...window.spatialProbe }));
	return { ...(values as Reading), ...counters, at: performance.now() };
}

const round = (value: number) => Math.round(value * 10) / 10;

function perSecond(from: Reading, to: Reading) {
	const seconds = (to.at - from.at) / 1000;
	const rate = (value: number) => round(value / seconds);
	return {
		taskMs: rate((to.TaskDuration - from.TaskDuration) * 1000),
		scriptMs: rate((to.ScriptDuration - from.ScriptDuration) * 1000),
		frames: rate(to.raf - from.raf),
		draws: rate(to.draws - from.draws),
		uploadKb: rate((to.uploadBytes - from.uploadBytes) / 1024),
		styles: rate(to.RecalcStyleCount - from.RecalcStyleCount),
		heapMb: round(to.JSHeapUsedSize / 1e6),
	};
}
type PhaseCost = ReturnType<typeof perSecond>;

async function phase(page: Page, cdp: CDPSession, act: () => Promise<unknown>): Promise<PhaseCost> {
	await cdp.send('HeapProfiler.collectGarbage');
	const from = await read(page, cdp);
	await act();
	return perSecond(from, await read(page, cdp));
}

const settled = (page: Page) =>
	page.waitForFunction(() => document.querySelector<HTMLElement>('[data-moving]')?.dataset.moving === 'false', null, {
		timeout: 15_000,
	});

async function measure(browser: Browser, experience: Experience, reducedMotion: boolean) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 900 },
		reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
		userAgent: USER_AGENT,
	});
	await context.addInitScript(instrument);
	if (experience.render)
		await context.addInitScript((render) => localStorage.setItem('product-browser-render', render), experience.render);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await cdp.send('Network.enable');
	const responses = new Map<string, string>();
	let bytes = 0;
	let requests = 0;
	let modelBytes = 0;
	cdp.on('Network.responseReceived', (event) => responses.set(event.requestId, event.response.url));
	cdp.on('Network.loadingFinished', (event) => {
		const url = responses.get(event.requestId);
		if (!url || url.startsWith('data:') || url.startsWith('blob:')) return;
		requests++;
		bytes += event.encodedDataLength;
		if (url.endsWith('.glb')) modelBytes += event.encodedDataLength;
	});
	const takeBytes = () => {
		const taken = { requests, kb: round(bytes / 1024), modelKb: round(modelBytes / 1024) };
		requests = bytes = modelBytes = 0;
		return taken;
	};

	const zero = await read(page, cdp).catch(() => undefined);
	await page.goto(ORIGIN + experience.path, { waitUntil: 'load' });
	await page.waitForTimeout(4000);
	const cold = takeBytes();
	const loaded = await read(page, cdp);
	const load = {
		taskMs: round((loaded.TaskDuration - (zero?.TaskDuration ?? 0)) * 1000),
		frames: loaded.raf,
		draws: loaded.draws,
		uploadKb: round(loaded.uploadBytes / 1024),
	};
	const backend = await page.evaluate(
		() =>
			document.querySelector<HTMLElement>('[data-backend]')?.dataset.backend ??
			(document.querySelector('canvas') ? 'webgl' : 'none'),
	);

	const idle = await phase(page, cdp, () => page.waitForTimeout(10_000));
	const stage = await page.locator(experience.stage).first().boundingBox();
	if (!stage) throw new Error(`${experience.path}: no stage`);
	const interaction = await phase(page, cdp, async () => {
		if (experience.interaction === 'orbit') {
			const x = stage.x + stage.width / 2;
			const y = Math.min(stage.y + stage.height / 2, 800);
			await page.mouse.move(x, y);
			await page.mouse.down();
			for (let step = 0; step < 60; step++) {
				await page.mouse.move(x + step * 4, y + Math.sin(step / 6) * 30);
				await page.waitForTimeout(16);
			}
			await page.mouse.up();
		} else {
			await page.locator('a[data-class]').first().click();
			await settled(page);
			await page.waitForTimeout(1000);
			await page.goBack();
			await settled(page);
		}
		await page.waitForTimeout(1000);
	});
	const rest = await phase(page, cdp, () => page.waitForTimeout(5000));
	const offScreen = await phase(page, cdp, async () => {
		await page.evaluate(() => {
			const spacer = document.createElement('div');
			spacer.id = 'spatial-probe-spacer';
			spacer.style.height = '5000px';
			document.body.append(spacer);
			window.scrollTo(0, document.body.scrollHeight);
		});
		await page.waitForTimeout(5000);
	});
	await page.evaluate(() => {
		document.getElementById('spatial-probe-spacer')?.remove();
		window.scrollTo(0, 0);
	});
	await page.waitForTimeout(1000);
	const hidden = await phase(page, cdp, async () => {
		await page.evaluate(() => {
			Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
			Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
			document.dispatchEvent(new Event('visibilitychange'));
		});
		await page.waitForTimeout(5000);
	});
	await page.evaluate(() => {
		Reflect.deleteProperty(document, 'hidden');
		Reflect.deleteProperty(document, 'visibilityState');
		document.dispatchEvent(new Event('visibilitychange'));
	});
	const minimized = await phase(page, cdp, async () => {
		const { windowId } = (await cdp.send('Browser.getWindowForTarget')) as { windowId: number };
		await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
		await page.waitForTimeout(5000);
		await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
	});
	await page.reload({ waitUntil: 'load' });
	await page.waitForTimeout(4000);
	const reload = takeBytes();
	await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href$="/showcases"], a[href="/"]')?.click());
	await page.waitForTimeout(2000);
	const left = await phase(page, cdp, () => page.waitForTimeout(5000));
	await context.close();
	return { backend, cold, reload, load, idle, interaction, rest, offScreen, hidden, minimized, left };
}

type Measurement = Awaited<ReturnType<typeof measure>>;
const PHASES = ['idle', 'interaction', 'rest', 'offScreen', 'hidden', 'minimized', 'left'] as const;

function median(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
}

function summary(runs: Measurement[]) {
	const of = <T>(pick: (run: Measurement) => T) => runs.map(pick);
	const spread = (values: number[]) => `${median(values)} [${Math.min(...values)}–${Math.max(...values)}]`;
	const rows: Record<string, Record<string, string>> = {
		cold: {
			requests: spread(of((run) => run.cold.requests)),
			kb: spread(of((run) => run.cold.kb)),
			modelKb: spread(of((run) => run.cold.modelKb)),
		},
		load: {
			taskMs: spread(of((run) => run.load.taskMs)),
			frames: spread(of((run) => run.load.frames)),
			draws: spread(of((run) => run.load.draws)),
			uploadKb: spread(of((run) => run.load.uploadKb)),
		},
		reload: { kb: spread(of((run) => run.reload.kb)) },
	};
	for (const name of PHASES) {
		const keys = Object.keys(runs[0][name]) as (keyof PhaseCost)[];
		rows[`${name} /s`] = Object.fromEntries(keys.map((key) => [key, spread(of((run) => run[name][key]))]));
	}
	return rows;
}

const PICTURED: Record<string, { path: string; change?: (page: Page) => Promise<unknown> }> = {
	'static-scene': { path: '/showcases/3d/static-scene' },
	'scene-cards': { path: '/showcases/3d' },
	'viewer-still-model': { path: '/showcases/3d/damaged-helmet' },
	customizer: {
		path: '/showcases/3d/customize/glam-velvet-sofa',
		change: (page) => page.locator('[aria-label="Presets"] button').nth(1).click(),
	},
	compose: { path: '/showcases/3d/compose' },
	produce: { path: '/showcases/3d/produce' },
};

async function pictures(browser: Browser, name: string, path: string, change?: (page: Page) => Promise<unknown>) {
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
	const style = { pid: 'P0', tid: 'T1', rid: 'R1', v: 1 };
	await page
		.context()
		.addCookies([{ name: 'v10r_style', value: encodeURIComponent(JSON.stringify(style)), url: ORIGIN }]);
	await page.addInitScript(() =>
		document.addEventListener('DOMContentLoaded', () => {
			const style = document.createElement('style');
			style.textContent =
				'*{background:transparent!important} html{background:#fff!important} [role=dialog],[aria-modal]{display:none!important}';
			document.head.append(style);
		}),
	);
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(ORIGIN + path, { waitUntil: 'load' });
	const canvas = page.locator('canvas').first();
	await canvas.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await page.waitForTimeout(6000);
	let taken = 0;
	const picture = async () => {
		const clip = await canvas.boundingBox();
		if (!clip) throw new Error(`${path}: no canvas`);
		const png = await page.screenshot({ clip });
		if (PICTURES) writeFileSync(`${PICTURES}/${name}-${taken++}.png`, png);
		return createHash('sha256').update(png).digest('hex').slice(0, 16);
	};
	const box = await canvas.boundingBox();
	if (!box) throw new Error(`${path}: no canvas`);
	const atRest = await picture();
	const x = box.x + box.width / 2;
	const y = Math.min(box.y + box.height / 2, 800);
	await page.mouse.move(x, y);
	await page.mouse.down();
	for (let step = 0; step < 30; step++) {
		await page.mouse.move(x + step * 5, y);
		await page.waitForTimeout(16);
	}
	await page.mouse.up();
	await page.waitForTimeout(1500);
	const orbited = await picture();
	await page.mouse.wheel(0, -300);
	await page.waitForTimeout(1500);
	const zoomed = await picture();
	await page.setViewportSize({ width: 1000, height: 800 });
	await canvas.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await page.waitForTimeout(1500);
	const resized = await picture();
	let changed: string | undefined;
	if (change) {
		await change(page);
		await page.waitForTimeout(1500);
		changed = await picture();
	}
	await page.close();
	return { atRest, orbited, zoomed, resized, changed, errors };
}

async function equivalence(browser: Browser) {
	const report: Record<string, unknown> = {};
	for (const [name, { path, change }] of Object.entries(PICTURED)) {
		if (ONLY && !ONLY.includes(name)) continue;
		report[name] = await pictures(browser, name, path, change);
	}
	return report;
}

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
try {
	if (args.includes('--equivalence')) {
		console.log(JSON.stringify(await equivalence(browser), null, 2));
	} else {
		const report: Record<string, unknown> = {};
		for (const [name, experience] of Object.entries(EXPERIENCES)) {
			if (ONLY && !ONLY.includes(name)) continue;
			for (const reducedMotion of [false, true]) {
				const runs: Measurement[] = [];
				for (let run = 0; run < RUNS; run++) runs.push(await measure(browser, experience, reducedMotion));
				const key = `${name}${reducedMotion ? ' (reduced motion)' : ''}`;
				report[key] = { backend: runs[0].backend, runs: RUNS, ...summary(runs) };
				if (!args.includes('--json')) {
					console.log(`\n${key} — ${runs[0].backend}, median [min–max] of ${RUNS}`);
					console.table(report[key] && summary(runs));
				}
			}
		}
		if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
	}
} finally {
	await browser.close();
}
