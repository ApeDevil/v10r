import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
	type AcceptanceScene,
	type DeviceRecord,
	type FallbackResult,
	FRAME_TARGET_MS,
	type Hardware,
	judge,
	MISSED_FRAME_MS,
	type ReadFacts,
	SCENE_NAMES,
	type SceneResult,
	unmeasuredRecord,
} from './device-record.ts';
import { browserVersion, DevtoolsPage, tabShowing } from './devtools-page.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const RECORD = option('record');
if (!RECORD) throw new Error('--record <file.json> names the record to fill');
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const RUNS = Number(option('runs') ?? 3);
const ONLY = option('only')?.split(',');
const wanted = (part: string) => !ONLY || ONLY.includes(part);
const REHEARSED = option('rehearse');
const REHEARSED_WITHOUT_WEBGL = args.includes('--without-webgl');
const REHEARSED_REDUCED_MOTION = args.includes('--reduced-motion');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const REHEARSAL_PORT = 9333;
const ENDPOINT = REHEARSED ? `http://127.0.0.1:${REHEARSAL_PORT}` : (option('endpoint') ?? 'http://127.0.0.1:9222');
const UNFOLDS = 4;
const SCROLLED_FRAMES = 240;
/** One run navigates sixteen times and the server renders sixty pages a minute. */
const UNFOLD_SPACING_MS = 22_000;

const REHEARSAL_PROFILES: Record<string, { width: number; height: number; pixelRatio: number; cpuSlowdown: number }> = {
	'mid-phone': { width: 412, height: 915, pixelRatio: 2.625, cpuSlowdown: 4 },
	'low-phone': { width: 360, height: 800, pixelRatio: 2, cpuSlowdown: 6 },
};
const REHEARSAL_AGENT =
	'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

const FIXED_STYLE = encodeURIComponent(JSON.stringify({ pid: 'P0', tid: 'T1', rid: 'R1', v: 1 }));
const PRODUCT_BROWSER = '/showcases/3d/product-browser/heat-pump';
const NARRATIVE = '/showcases/3d/intention-to-architecture';
interface Scene {
	path: string;
	drawing: 'svg' | '3d';
	motion: 'unfold' | 'scroll';
	reducedMotion: boolean;
}
const SCENES: Record<AcceptanceScene, Scene> = {
	'unfold-svg': { path: PRODUCT_BROWSER, drawing: 'svg', motion: 'unfold', reducedMotion: false },
	'unfold-webgl': { path: PRODUCT_BROWSER, drawing: '3d', motion: 'unfold', reducedMotion: false },
	'unfold-svg-reduced-motion': { path: PRODUCT_BROWSER, drawing: 'svg', motion: 'unfold', reducedMotion: true },
	'narrative-svg': { path: NARRATIVE, drawing: 'svg', motion: 'scroll', reducedMotion: false },
	'narrative-svg-reduced-motion': { path: NARRATIVE, drawing: 'svg', motion: 'scroll', reducedMotion: true },
};

interface Frame {
	busy: number;
	interval: number;
	moving: boolean;
}

declare global {
	interface Window {
		deviceFrames: { start: () => void; stop: () => Frame[] };
	}
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(page: DevtoolsPage, what: string, holds: () => boolean, limitMs = 15_000) {
	const end = performance.now() + limitMs;
	while (!(await page.run(holds, null))) {
		if (performance.now() > end) return Promise.reject(new Error(`waited in vain for ${what}`));
		await pause(100);
	}
}

function instrument() {
	const recorded: Frame[] = [];
	let running = false;
	let before = 0;
	let open: { frame: Frame; started: number } | undefined;
	const afterRendering = new MessageChannel();
	afterRendering.port1.onmessage = () => {
		if (open) open.frame.busy = performance.now() - open.started;
		open = undefined;
	};
	const each = (time: number) => {
		if (!running) return;
		const started = performance.now();
		const moving = document.querySelector('[data-moving="true"]') !== null;
		const frame = { busy: 0, interval: before ? time - before : 0, moving };
		recorded.push(frame);
		before = time;
		open = { frame, started };
		afterRendering.port2.postMessage(null);
		requestAnimationFrame(each);
	};
	window.deviceFrames = {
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

async function unfoldAndCollapse(times: number) {
	const stage = document.querySelector<HTMLElement>('[data-testid="product-stage"]');
	if (!stage) throw new Error('no stage');
	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	const arrive = async (selector: string) => {
		const from = stage.dataset.class;
		stage.querySelector<HTMLAnchorElement>(selector)?.click();
		const end = performance.now() + 20_000;
		while (stage.dataset.class === from || stage.dataset.moving === 'true') {
			if (performance.now() > end) throw new Error(`the stage never settled after ${selector}`);
			await wait(20);
		}
		await wait(100);
	};
	for (let time = 0; time < times; time++) {
		await arrive('a[data-class="heat-pump/air-to-water"]');
		await arrive('a[data-trail="heat-pump/air-to-water"]');
	}
}

async function scrollThrough(frames: number) {
	const narrative = document.querySelector<HTMLElement>('[data-glyph-narrative]');
	if (!narrative) throw new Error('no narrative');
	const box = narrative.getBoundingClientRect();
	const top = box.top + window.scrollY;
	const reach = box.height - window.innerHeight / 2;
	for (let frame = 0; frame <= frames; frame++) {
		window.scrollTo({ top: top + (reach * frame) / frames, behavior: 'instant' });
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}
}

const move = (page: DevtoolsPage, scene: Scene) =>
	scene.motion === 'unfold' ? page.run(unfoldAndCollapse, UNFOLDS) : page.run(scrollThrough, SCROLLED_FRAMES);

const percentile = (values: readonly number[], share: number) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
};
const tenth = (value: number) => Math.round(value * 10) / 10;
const shareOver = (values: number[], limit: number) =>
	Math.round((1000 * values.filter((value) => value > limit).length) / Math.max(1, values.length)) / 1000;

const batteryNow = (page: DevtoolsPage) =>
	page.run(async () => {
		const source = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> };
		const battery = await source.getBattery?.();
		return battery ? { percent: Math.round(battery.level * 100), charging: battery.charging } : null;
	}, null);

const displayRate = (page: DevtoolsPage) =>
	page.run(async () => {
		const times: number[] = [];
		for (let frame = 0; frame < 90; frame++)
			times.push(await new Promise<number>((resolve) => requestAnimationFrame(resolve)));
		const intervals = times.slice(1).map((time, at) => time - times[at]);
		return Math.round(1000 / intervals.sort((a, b) => a - b)[Math.floor(intervals.length / 2)]);
	}, null);

async function openScene(page: DevtoolsPage, path: string, drawing: Scene['drawing'] | null) {
	await page.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => undefined);
	await page.run((choice) => {
		if (choice === null) localStorage.removeItem('product-browser-render');
		else localStorage.setItem('product-browser-render', choice);
		localStorage.setItem('product-browser-motion', 'off');
	}, drawing);
	await page.visit(ORIGIN + path);
	if (path === PRODUCT_BROWSER)
		await until(
			page,
			'the stage',
			() => document.querySelector('[data-testid="product-stage"] .frame:not(.either)') !== null,
		);
	else await until(page, 'the narrative', () => document.querySelector('[data-narrative-controls] button') !== null);
	await pause(1500);
	if (await page.run(() => document.hidden, null)) throw new Error('the page is hidden: unlock the screen and show it');
	if (REHEARSED) await page.send('Emulation.setCPUThrottlingRate', { rate: REHEARSAL_PROFILES[REHEARSED].cpuSlowdown });
}

const drawingOnStage = (page: DevtoolsPage) =>
	page.run(
		() => document.querySelector<HTMLElement>('[data-testid="product-stage"]')?.dataset.backend as 'svg' | 'webgl',
		null,
	);

async function sceneResult(page: DevtoolsPage, scene: Scene): Promise<SceneResult | 'unavailable'> {
	const runs: Frame[][] = [];
	let displayHz = 0;
	for (let run = 0; run < RUNS; run++) {
		const started = performance.now();
		await openScene(page, scene.path, scene.drawing);
		if (scene.drawing === '3d' && (await drawingOnStage(page)) !== 'webgl') return 'unavailable';
		displayHz = await displayRate(page);
		await move(page, scene);
		await page.run(() => window.deviceFrames.start(), null);
		await move(page, scene);
		const frames = await page.run(() => window.deviceFrames.stop(), null);
		runs.push(scene.motion === 'unfold' && !scene.reducedMotion ? frames.filter(({ moving }) => moving) : frames);
		if (scene.motion === 'unfold') await pause(Math.max(0, UNFOLD_SPACING_MS - (performance.now() - started)));
	}
	const busy = runs.flat().map((frame) => frame.busy);
	const intervals = runs.flat().map((frame) => frame.interval);
	if (busy.length === 0) throw new Error('no frame was recorded');
	return {
		capturedAt: new Date().toISOString(),
		runs: RUNS,
		frames: busy.length,
		displayHz,
		battery: await batteryNow(page),
		busyP50: tenth(percentile(busy, 0.5)),
		busyP95: tenth(percentile(busy, 0.95)),
		busyP50PerRun: runs.map((frames) =>
			tenth(
				percentile(
					frames.map((frame) => frame.busy),
					0.5,
				),
			),
		),
		intervalP50: tenth(percentile(intervals, 0.5)),
		intervalP95: tenth(percentile(intervals, 0.95)),
		overTargetShare: shareOver(busy, FRAME_TARGET_MS),
		missedShare: shareOver(intervals, MISSED_FRAME_MS),
	};
}

async function lostContext(page: DevtoolsPage): Promise<FallbackResult | 'unavailable'> {
	await openScene(page, PRODUCT_BROWSER, '3d');
	if ((await drawingOnStage(page)) !== 'webgl') return 'unavailable';
	const place = () =>
		page.run(() => document.querySelector<HTMLElement>('[data-testid="product-stage"]')?.dataset.class, null);
	const before = await place();
	await page.run(() => {
		const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="product-stage"] canvas');
		const context = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
		context?.getExtension('WEBGL_lose_context')?.loseContext();
	}, null);
	await until(
		page,
		'the SVG drawing after the lost context',
		() => document.querySelector<HTMLElement>('[data-testid="product-stage"]')?.dataset.backend === 'svg',
	).catch(() => undefined);
	const drawingAfterLoss = await drawingOnStage(page);
	const placeKept = (await place()) === before;
	const stillNavigates = await page.run(unfoldAndCollapse, 1).then(
		() => true,
		() => false,
	);
	return { drawingAfterLoss, placeKept, stillNavigates };
}

function hardwareOf(agent: string, model: string | null): Hardware {
	if (REHEARSED || /sdk_gphone|emulator/i.test(model ?? '')) return 'simulated';
	return /Android/.test(agent) ? 'android' : 'unconfirmed';
}

async function readFacts(page: DevtoolsPage): Promise<ReadFacts> {
	const version = await browserVersion(ENDPOINT);
	await openScene(page, PRODUCT_BROWSER, null);
	const facts = await page.run(async () => {
		const agent = navigator as Navigator & {
			deviceMemory?: number;
			userAgentData?: {
				getHighEntropyValues: (names: string[]) => Promise<{ model?: string; platformVersion?: string }>;
			};
		};
		const named = await agent.userAgentData?.getHighEntropyValues(['model', 'platformVersion']);
		const context = document.createElement('canvas').getContext('webgl2');
		const unmasked = context?.getExtension('WEBGL_debug_renderer_info');
		const renderer = context?.getParameter(unmasked?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER);
		context?.getExtension('WEBGL_lose_context')?.loseContext();
		const answer = await fetch('/_app/version.json');
		return {
			model: named?.model || null,
			platformVersion: named?.platformVersion || null,
			appVersion: answer.ok ? ((await answer.json()) as { version: string }).version : null,
			screen: { width: screen.width, height: screen.height, pixelRatio: devicePixelRatio },
			cores: navigator.hardwareConcurrency,
			memoryGb: agent.deviceMemory ?? null,
			webglRenderer: renderer ? String(renderer) : null,
		};
	}, null);
	return {
		hardware: hardwareOf(version['User-Agent'], facts.model),
		browser: version.Browser,
		...facts,
		drawingChosen: await drawingOnStage(page),
	};
}

function assertSameDevice(before: ReadFacts | null, now: ReadFacts) {
	if (!before) return;
	for (const name of ['hardware', 'browser', 'model', 'appVersion', 'webglRenderer'] as const)
		if (before[name] !== now[name])
			throw new Error(
				`${name} was ${before[name]} and is ${now[name]}: start a new record for another device or build`,
			);
}

interface TraceEvent {
	name: string;
	ph: string;
	dur?: number;
}

async function recordTrace(page: DevtoolsPage, read: ReadFacts, file: string) {
	const name: AcceptanceScene = read.drawingChosen === 'webgl' ? 'unfold-webgl' : 'unfold-svg';
	const scene = SCENES[name];
	await openScene(page, scene.path, scene.drawing);
	await move(page, scene);
	const categories = [
		'devtools.timeline',
		'disabled-by-default-devtools.timeline',
		'disabled-by-default-devtools.timeline.frame',
	];
	const text = await page.traced(categories, () => move(page, scene));
	const { traceEvents } = JSON.parse(text.toString('utf8')) as { traceEvents: TraceEvent[] };
	const count = (event: string) => traceEvents.filter(({ name: found }) => found === event).length;
	const gpuTasks = traceEvents.filter(({ name: found }) => found === 'GPUTask');
	const zipped = gzipSync(text);
	writeFileSync(file, zipped);
	return {
		file: basename(file),
		sha256: createHash('sha256').update(zipped).digest('hex'),
		bytes: zipped.length,
		scene: name,
		capturedAt: new Date().toISOString(),
		browser: read.browser,
		hardware: read.hardware,
		framesDrawn: count('DrawFrame'),
		framesDropped: count('DroppedFrame'),
		gpuBusyMs: gpuTasks.length === 0 ? null : tenth(gpuTasks.reduce((sum, { dur }) => sum + (dur ?? 0), 0) / 1000),
	};
}

async function rehearsalBrowser() {
	const home = mkdtempSync(join(tmpdir(), 'device-acceptance-'));
	const browser = spawn(
		CHROMIUM,
		[
			'--headless=new',
			'--no-sandbox',
			'--no-first-run',
			'--disable-background-networking',
			'--disable-component-update',
			REHEARSED_WITHOUT_WEBGL ? '--disable-3d-apis' : '--enable-unsafe-swiftshader',
			`--remote-debugging-port=${REHEARSAL_PORT}`,
			`--user-data-dir=${home}`,
			`${ORIGIN}${PRODUCT_BROWSER}`,
		],
		{ stdio: 'ignore' },
	);
	for (let attempt = 0; attempt < 50; attempt++) {
		const answers = await tabShowing(ENDPOINT, new URL(ORIGIN).origin).then(
			() => true,
			() => false,
		);
		if (answers) break;
		await pause(200);
	}
	return async () => {
		const gone = new Promise((resolve) => browser.once('exit', resolve));
		browser.kill();
		await gone;
		await pause(500);
		rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	};
}

async function simulatePhone(page: DevtoolsPage, profileName: string) {
	const { width, height, pixelRatio } = REHEARSAL_PROFILES[profileName];
	await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: pixelRatio, mobile: true });
	await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
	await page.send('Emulation.setUserAgentOverride', { userAgent: REHEARSAL_AGENT });
	await page.send('Emulation.setEmulatedMedia', {
		features: [{ name: 'prefers-reduced-motion', value: REHEARSED_REDUCED_MOTION ? 'reduce' : 'no-preference' }],
	});
}

async function fill(page: DevtoolsPage, record: DeviceRecord, save: () => void) {
	await page.send('Page.enable');
	await page.send('Network.setCookie', { name: 'v10r_style', value: FIXED_STYLE, url: ORIGIN });
	await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrument})()` });
	const read = await readFacts(page);
	assertSameDevice(record.read, read);
	record.read = read;
	save();
	const reducedMotion = await page.run(() => matchMedia('(prefers-reduced-motion: reduce)').matches, null);
	for (const name of SCENE_NAMES) {
		const scene = SCENES[name];
		if (scene.reducedMotion !== reducedMotion || !wanted(name)) continue;
		record.scenes[name] = await sceneResult(page, scene);
		save();
		console.log(name, JSON.stringify(record.scenes[name]));
	}
	if (reducedMotion) return;
	if (wanted('fallback')) {
		record.fallback = await lostContext(page);
		save();
		await pause(UNFOLD_SPACING_MS);
	}
	if (!wanted('trace')) return;
	record.trace = await recordTrace(page, read, `${RECORD?.replace(/\.json$/, '')}.trace.json.gz`);
	save();
}

if (REHEARSED && !REHEARSAL_PROFILES[REHEARSED])
	throw new Error(`--rehearse takes ${Object.keys(REHEARSAL_PROFILES).join(' or ')}`);
const record: DeviceRecord = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : unmeasuredRecord();
const save = () => writeFileSync(RECORD, `${JSON.stringify(record, null, '\t')}\n`);
const closeBrowser = REHEARSED ? await rehearsalBrowser() : undefined;
try {
	const page = await DevtoolsPage.open(await tabShowing(ENDPOINT, new URL(ORIGIN).origin));
	if (REHEARSED) await simulatePhone(page, REHEARSED);
	try {
		await fill(page, record, save);
	} finally {
		await page
			.run(() => {
				localStorage.removeItem('product-browser-render');
				localStorage.removeItem('product-browser-motion');
			}, null)
			.catch(() => undefined);
		page.close();
	}
} finally {
	await closeBrowser?.();
}
console.log(JSON.stringify(judge(record), null, 2));
