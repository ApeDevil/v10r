/**
 * Spatial frame probe: how long each frame of an adaptive spatial scene keeps the main thread, and
 * how far apart its frames land, on fixed simulated device profiles, for one build or two in turn.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/spatial-frame-probe.ts [--origin http://localhost:4180] [--against http://localhost:4181] [--runs 3] [--only unfold-svg] [--profiles low-phone] [--json]
 *
 * What it can and cannot show: spatial-frame.md, beside this file.
 */
import { type Browser, type BrowserContext, type CDPSession, chromium, type Page } from 'playwright';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ORIGINS = { tested: option('origin') ?? 'http://localhost:4180', against: option('against') };
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',');
const ONLY_PROFILES = option('profiles')?.split(',');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const FRAME_MS = 1000 / 60;
/** An interval past this is a refresh missed: one and a half of a 60 Hz display's. */
const MISSED_MS = FRAME_MS * 1.5;
const UNFOLDS = 4;
const SCROLLED_FRAMES = 240;
const MEMORY_CYCLES = 30;

interface Profile {
	width: number;
	height: number;
	pixelRatio: number;
	touch: boolean;
	cpuSlowdown: number;
	/** Megabytes the page's script may hold, and the size of its young generation. */
	heapLimit?: { old: number; young: number };
}

const DESKTOP: Profile = { width: 1280, height: 900, pixelRatio: 1, touch: false, cpuSlowdown: 1 };
const MID_PHONE: Profile = { width: 412, height: 915, pixelRatio: 2.625, touch: true, cpuSlowdown: 4 };
const LOW_PHONE: Profile = { width: 360, height: 800, pixelRatio: 2, touch: true, cpuSlowdown: 6 };
const PROFILES: Record<string, Profile> = {
	desktop: DESKTOP,
	'mid-phone': MID_PHONE,
	'low-phone': LOW_PHONE,
	'low-phone-small-heap': { ...LOW_PHONE, heapLimit: { old: 48, young: 1 } },
};

type Motion = 'unfold' | 'scroll';
interface Scene {
	path: string;
	render: 'svg' | '3d';
	motion: Motion;
	reducedMotion?: true;
}

const PRODUCT_BROWSER = '/showcases/3d/product-browser/heat-pump';
const NARRATIVE = '/showcases/3d/intention-to-architecture';
const SCENES: Record<string, Scene> = {
	'unfold-svg': { path: PRODUCT_BROWSER, render: 'svg', motion: 'unfold' },
	'unfold-webgl-software': { path: PRODUCT_BROWSER, render: '3d', motion: 'unfold' },
	'unfold-svg-reduced-motion': { path: PRODUCT_BROWSER, render: 'svg', motion: 'unfold', reducedMotion: true },
	'narrative-svg': { path: NARRATIVE, render: 'svg', motion: 'scroll' },
	'narrative-svg-reduced-motion': { path: NARRATIVE, render: 'svg', motion: 'scroll', reducedMotion: true },
};

interface Frame {
	/** From the start of the frame's first callback until the page could run its next task. */
	busy: number;
	/** Since the frame before. */
	interval: number;
	moving: boolean;
}

declare global {
	interface Window {
		spatialFrames: { recorded: Frame[]; start: () => void; stop: () => Frame[] };
	}
}

function instrument() {
	const recorded: Frame[] = [];
	let running = false;
	let before = 0;
	const afterRendering = new MessageChannel();
	let open: { frame: Frame; started: number } | undefined;
	afterRendering.port1.onmessage = () => {
		if (open) open.frame.busy = performance.now() - open.started;
		open = undefined;
	};
	const inMotion = () => document.querySelector('[data-moving="true"]') !== null;
	const each = (time: number) => {
		if (!running) return;
		const started = performance.now();
		const frame = { busy: 0, interval: before ? time - before : 0, moving: inMotion() };
		recorded.push(frame);
		before = time;
		open = { frame, started };
		afterRendering.port2.postMessage(null);
		requestAnimationFrame(each);
	};
	window.spatialFrames = {
		recorded,
		start() {
			recorded.length = 0;
			before = 0;
			running = true;
			requestAnimationFrame(each);
		},
		stop() {
			running = false;
			return recorded.filter((frame) => frame.busy > 0 && frame.interval > 0);
		},
	};
}

async function unfoldAndCollapse(page: Page) {
	await page.evaluate(async (times) => {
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
	}, UNFOLDS);
}

async function scrollThrough(page: Page) {
	await page.evaluate(async (frames) => {
		const narrative = document.querySelector<HTMLElement>('[data-glyph-narrative]');
		if (!narrative) throw new Error('no narrative');
		const box = narrative.getBoundingClientRect();
		const top = box.top + window.scrollY;
		const reach = box.height - window.innerHeight / 2;
		for (let frame = 0; frame <= frames; frame++) {
			window.scrollTo({ top: top + (reach * frame) / frames, behavior: 'instant' });
			await new Promise((resolve) => requestAnimationFrame(resolve));
		}
	}, SCROLLED_FRAMES);
}

const MOTIONS: Record<Motion, (page: Page) => Promise<void>> = { unfold: unfoldAndCollapse, scroll: scrollThrough };

async function opened(browser: Browser, origin: string, scene: Scene, profile: Profile) {
	const context = await browser.newContext({
		viewport: { width: profile.width, height: profile.height },
		deviceScaleFactor: profile.pixelRatio,
		hasTouch: profile.touch,
		isMobile: profile.touch,
		reducedMotion: scene.reducedMotion ? 'reduce' : 'no-preference',
		userAgent:
			'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
	});
	const style = encodeURIComponent(JSON.stringify({ pid: 'P0', tid: 'T1', rid: 'R1', v: 1 }));
	await context.addCookies([{ name: 'v10r_style', value: style, url: origin }]);
	await context.addInitScript(instrument);
	await context.addInitScript((render) => {
		localStorage.setItem('product-browser-render', render);
		localStorage.setItem('product-browser-motion', 'off');
	}, scene.render);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await page.goto(origin + scene.path, { waitUntil: 'load' });
	if (scene.motion === 'unfold') await page.locator('[data-testid="product-stage"] .frame:not(.either)').waitFor();
	else
		await page
			.locator('[data-narrative-controls] [role="radiogroup"], [data-narrative-controls] button')
			.first()
			.waitFor();
	await page.waitForTimeout(1500);
	if (scene.render === '3d') await page.locator('[data-testid="product-stage"][data-backend="webgl"]').waitFor();
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
	return { context, page, cdp };
}

async function metricsOf(cdp: CDPSession) {
	const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
	return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
}

async function framesOf(browser: Browser, origin: string, scene: Scene, profile: Profile) {
	const { context, page, cdp } = await opened(browser, origin, scene, profile);
	// Once unmeasured, so that every run finds the code compiled.
	await MOTIONS[scene.motion](page);
	const before = await metricsOf(cdp);
	await page.evaluate(() => window.spatialFrames.start());
	await MOTIONS[scene.motion](page);
	const recorded = await page.evaluate(() => window.spatialFrames.stop());
	const after = await metricsOf(cdp);
	await context.close();
	const frames =
		scene.motion === 'unfold' && !scene.reducedMotion ? recorded.filter((frame) => frame.moving) : recorded;
	const each = (name: string) => ((after[name] - before[name]) * 1000) / recorded.length;
	return {
		frames,
		script: each('ScriptDuration'),
		style: each('RecalcStyleDuration'),
		layout: each('LayoutDuration'),
	};
}

const at = (values: readonly number[], share: number) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
};
const round = (value: number) => Math.round(value * 10) / 10;

type Run = Awaited<ReturnType<typeof framesOf>>;

function summary(runs: Run[]) {
	const busy = runs.flatMap((run) => run.frames.map((frame) => frame.busy));
	const intervals = runs.flatMap((run) => run.frames.map((frame) => frame.interval));
	const medians = runs.map((run) =>
		at(
			run.frames.map((frame) => frame.busy),
			0.5,
		),
	);
	const share = (values: number[], limit: number) =>
		`${round((100 * values.filter((value) => value > limit).length) / Math.max(1, values.length))} %`;
	const middle = (of: (run: Run) => number) => round(at(runs.map(of), 0.5));
	return {
		frames: busy.length,
		'busy p50': round(at(busy, 0.5)),
		'p50 per run': `${round(Math.min(...medians))}–${round(Math.max(...medians))}`,
		'busy p95': round(at(busy, 0.95)),
		'busy max': round(Math.max(0, ...busy)),
		'busy > 16.7': share(busy, FRAME_MS),
		'interval p50': round(at(intervals, 0.5)),
		'interval p95': round(at(intervals, 0.95)),
		'refresh missed': share(intervals, MISSED_MS),
		script: middle((run) => run.script),
		style: middle((run) => run.style),
		layout: middle((run) => run.layout),
	};
}

/** Answers repeated page data from its first answer, so that a long run stays inside the server's render budget. */
async function rememberPageData(context: BrowserContext) {
	const answers = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
	await context.route('**/__data.json*', async (route) => {
		const address = route.request().url();
		let answer = answers.get(address);
		if (!answer) {
			const response = await route.fetch();
			answer = { status: response.status(), headers: response.headers(), body: await response.body() };
			if (!response.ok()) throw new Error(`${answer.status} for ${address}`);
			answers.set(address, answer);
		}
		await route.fulfill(answer);
	});
}

/** Navigates many times in a small heap, tells the page memory is critical, and looks at what is left. */
async function underPressure(browser: Browser, origin: string, render: Scene['render']) {
	const scene: Scene = { path: PRODUCT_BROWSER, render, motion: 'unfold' };
	const { context, page, cdp } = await opened(browser, origin, scene, { ...LOW_PHONE, cpuSlowdown: 1 });
	await rememberPageData(context);
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const picture = () =>
		page.evaluate(() => {
			const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="product-stage"] canvas');
			return {
				backend: document.querySelector<HTMLElement>('[data-testid="product-stage"]')?.dataset.backend,
				paths: document.querySelectorAll('[data-testid="product-stage"] svg path').length,
				canvasPixels: canvas ? canvas.width * canvas.height : 0,
				buffers: Number(canvas?.dataset.buffers ?? 0),
			};
		});
	const held = async () => {
		for (let pass = 0; pass < 3; pass++) await cdp.send('HeapProfiler.collectGarbage');
		const metrics = await metricsOf(cdp);
		return { heapMb: round(metrics.JSHeapUsedSize / 1e6), nodes: metrics.Nodes, listeners: metrics.JSEventListeners };
	};
	await unfoldAndCollapse(page);
	const first = { ...(await held()), ...(await picture()) };
	for (let cycle = UNFOLDS; cycle < MEMORY_CYCLES; cycle += UNFOLDS) await unfoldAndCollapse(page);
	const last = { ...(await held()), ...(await picture()) };
	await cdp.send('Memory.simulatePressureNotification', { level: 'critical' });
	await unfoldAndCollapse(page);
	const afterPressure = { ...(await held()), ...(await picture()) };
	await context.close();
	return { first, last, afterPressure, errors };
}

const launched = (heapLimit?: Profile['heapLimit']) =>
	chromium.launch({
		executablePath: CHROMIUM,
		args: [
			'--enable-unsafe-swiftshader',
			...(heapLimit
				? [`--js-flags=--max-old-space-size=${heapLimit.old} --max-semi-space-size=${heapLimit.young}`]
				: []),
		],
	});

const report: Record<string, unknown> = {};
const sides = Object.entries(ORIGINS).filter((side): side is [string, string] => side[1] !== undefined);
for (const [profileName, profile] of Object.entries(PROFILES)) {
	if (ONLY_PROFILES && !ONLY_PROFILES.includes(profileName)) continue;
	const browser = await launched(profile.heapLimit);
	try {
		for (const [sceneName, scene] of Object.entries(SCENES)) {
			if (ONLY && !ONLY.includes(sceneName)) continue;
			const runs: Record<string, Run[]> = Object.fromEntries(sides.map(([side]) => [side, []]));
			for (let run = 0; run < RUNS; run++)
				for (const [side, origin] of run % 2 ? [...sides].reverse() : sides)
					runs[side].push(await framesOf(browser, origin, scene, profile));
			for (const [side] of sides) report[`${sceneName} · ${profileName} · ${side}`] = summary(runs[side]);
		}
	} finally {
		await browser.close();
	}
}
if (!ONLY || ONLY.includes('memory')) {
	const browser = await launched(PROFILES['low-phone-small-heap'].heapLimit);
	try {
		for (const render of ['svg', '3d'] as const)
			for (const [side, origin] of sides)
				report[`memory · ${render} · ${side}`] = await underPressure(browser, origin, render);
	} finally {
		await browser.close();
	}
}

if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
	const entries = Object.entries(report);
	console.table(Object.fromEntries(entries.filter(([name]) => !name.startsWith('memory'))));
	for (const [name, held] of entries.filter(([key]) => key.startsWith('memory')))
		console.log(name, JSON.stringify(held));
}
