/**
 * Viewer memory probe: what the model viewer and customizer still hold after they are opened,
 * changed and closed again and again, read from a production build served by `serve-build-output.ts`.
 *
 * Each scenario warms up, repeats its cycle and reads the page every cycle without forcing a
 * collection (`held…`: what a visitor's page holds) and once at both ends after forced
 * collections (`…AfterGc`: what is unreachable by any collection, a leak). `liveCanvasesLost`
 * counts canvases still on the page whose GPU context the browser took away.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/viewer-memory-probe.ts [--origin http://localhost:4180] [--cycles 24] [--only dialog,clips] [--json]
 *
 * Serve with `.env.placeholder`, `VERCEL=1` and `VERCEL_ENV=production`. GPU bytes are estimated
 * from the sizes passed to the API (4 bytes a texel, a third more with mipmaps) in headless
 * Chromium with SwiftShader: not what a driver reserves on real hardware.
 */
import { createHash } from 'node:crypto';
import { type Browser, type CDPSession, chromium, type Page } from 'playwright';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const CYCLES = Number(option('cycles') ?? 24);
const WARMUP = 3;
const ONLY = option('only')?.split(',');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const USER_AGENT =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

interface Held {
	contextsMade: number;
	contexts: number;
	gpuMb: number;
	bitmaps: number;
	bitmapMb: number;
	liveCanvasesLost: number;
}

declare global {
	interface Window {
		viewerMemory: { held: () => Held; frames: () => number };
	}
}

function instrument() {
	interface Holding {
		sizes: Map<object, number>;
		bound: Map<number, object | null>;
	}
	const contexts: WeakRef<WebGL2RenderingContext>[] = [];
	const holdings = new WeakMap<object, Holding>();
	const bitmaps: { ref: WeakRef<ImageBitmap>; bytes: number }[] = [];
	const lost = new WeakSet<HTMLCanvasElement>();
	let frames = 0;

	const getContext = HTMLCanvasElement.prototype.getContext as (...values: unknown[]) => unknown;
	HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...values: unknown[]) {
		const context = getContext.apply(this, values) as WebGL2RenderingContext | null;
		if (context && String(values[0]).startsWith('webgl') && !holdings.has(context)) {
			holdings.set(context, { sizes: new Map(), bound: new Map() });
			contexts.push(new WeakRef(context));
			this.addEventListener('webglcontextlost', () => lost.add(this));
			this.addEventListener('webglcontextrestored', () => lost.delete(this));
		}
		return context;
	} as typeof HTMLCanvasElement.prototype.getContext;

	const prototype = WebGL2RenderingContext.prototype as unknown as Record<string, (...values: never[]) => unknown>;
	const wrap = (name: string, after: (holding: Holding, values: never[], gl: WebGL2RenderingContext) => void) => {
		const own = prototype[name];
		prototype[name] = function (this: WebGL2RenderingContext, ...values: never[]) {
			const result = own.apply(this, values);
			const holding = holdings.get(this);
			if (holding) after(holding, values, this);
			return result;
		};
	};
	const bind = (holding: Holding, [target, object]: never[]) => holding.bound.set(target, object);
	const forget = (holding: Holding, [object]: never[]) => holding.sizes.delete(object);
	const resize = (holding: Holding, target: number, bytes: number) => {
		const object = holding.bound.get(target);
		if (object) holding.sizes.set(object, bytes);
	};
	const face = (gl: WebGL2RenderingContext, target: number) =>
		target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z ? gl.TEXTURE_CUBE_MAP : target;
	wrap('bindBuffer', bind);
	wrap('bindTexture', bind);
	wrap('bindRenderbuffer', bind);
	for (const name of ['deleteBuffer', 'deleteTexture', 'deleteRenderbuffer']) wrap(name, forget);
	wrap('bufferData', (holding, [target, data]: never[]) =>
		resize(holding, target, typeof data === 'number' ? data : ((data as ArrayBufferView | null)?.byteLength ?? 0)),
	);
	wrap('texStorage2D', (holding, [target, levels, , width, height]: never[]) =>
		resize(holding, target, width * height * 4 * ((levels as number) > 1 ? 4 / 3 : 1)),
	);
	wrap('texImage2D', (holding, values: never[], gl) => {
		if (values.length >= 9) resize(holding, face(gl, values[0]), (values[3] as number) * (values[4] as number) * 4);
	});
	wrap('renderbufferStorageMultisample', (holding, [target, samples, , width, height]: never[]) =>
		resize(holding, target, width * height * 4 * Math.max(1, samples)),
	);
	for (const name of ['drawElements', 'drawArrays']) wrap(name, () => frames++);

	const decode = window.createImageBitmap as (...values: unknown[]) => Promise<ImageBitmap>;
	window.createImageBitmap = (async (...values: unknown[]) => {
		const bitmap = await decode.apply(window, values);
		bitmaps.push({ ref: new WeakRef(bitmap), bytes: bitmap.width * bitmap.height * 4 });
		return bitmap;
	}) as typeof window.createImageBitmap;

	const mb = (bytes: number) => Math.round(bytes / 1024 / 102.4) / 10;
	window.viewerMemory = {
		frames: () => frames,
		held: () => {
			const live = contexts.map((ref) => ref.deref()).filter((gl) => gl && !gl.isContextLost());
			const bytes = live.reduce((sum, gl) => {
				const sizes = gl ? holdings.get(gl)?.sizes : undefined;
				return sum + [...(sizes?.values() ?? [])].reduce((total, size) => total + size, 0);
			}, 0);
			const open = bitmaps.filter(({ ref }) => (ref.deref()?.width ?? 0) > 0);
			return {
				contextsMade: contexts.length,
				contexts: live.length,
				gpuMb: mb(bytes),
				bitmaps: open.length,
				bitmapMb: mb(open.reduce((sum, bitmap) => sum + bitmap.bytes, 0)),
				liveCanvasesLost: [...document.querySelectorAll('canvas')].filter((canvas) => lost.has(canvas)).length,
			};
		},
	};
}

/** Playwright's element handles keep a removed canvas alive: this file waits on locators only. */
const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

async function drawn(page: Page, selector: string) {
	await page.locator(`${selector} canvas`).first().waitFor();
	await page.waitForLoadState('networkidle');
	await pause(page, 700);
}

async function openPage(page: Page, path: string, selector: string) {
	await page.goto(ORIGIN + path, { waitUntil: 'load' });
	const consent = page.getByRole('button', { name: 'Reject all' });
	if (await consent.isVisible({ timeout: 3000 }).catch(() => false)) await consent.click();
	await drawn(page, selector);
}

const VIEWER = '.viewer-content';
const FULL_PAGE = '.viewport';

async function openDialog(page: Page, model: string) {
	await page.getByRole('button', { name: `View ${model} in 3D viewer` }).click();
	await page.locator(`${VIEWER} canvas`).waitFor();
}

async function closeDialog(page: Page) {
	await page.keyboard.press('Escape');
	await page.locator(VIEWER).waitFor({ state: 'detached' });
	await pause(page, 100);
}

interface Scenario {
	start: (page: Page) => Promise<unknown>;
	cycle: (page: Page, at: number) => Promise<unknown>;
	/** Reads once per scenario, after the last cycle: what the visitor still sees. */
	picture?: string;
}

let glbRequests = { finished: 0, cancelled: 0 };

const SCENARIOS: Record<string, Scenario> = {
	/** The gallery stays open behind the dialog, so its cards are the oldest canvases on the page. */
	dialog: {
		start: (page) => openPage(page, '/showcases/3d', '.canvas-container'),
		cycle: async (page) => {
			await openDialog(page, 'Glam Velvet Sofa');
			await drawn(page, VIEWER);
			await closeDialog(page);
		},
		picture: '.canvas-container canvas',
	},
	/** The dialog closes while the model is still downloading. */
	interrupted: {
		start: async (page) => {
			await openPage(page, '/showcases/3d', '.canvas-container');
			await page.route('**/GlamVelvetSofa.glb', async (route) => {
				await new Promise((resolve) => setTimeout(resolve, 600));
				await route.continue().catch(() => {});
			});
		},
		cycle: async (page) => {
			await openDialog(page, 'Glam Velvet Sofa');
			await pause(page, 150);
			await closeDialog(page);
			await pause(page, 1500);
		},
	},
	/** The full-page viewer and the customizer, one after the other, without reloading. */
	routes: {
		start: (page) => openPage(page, '/showcases/3d/glam-velvet-sofa', FULL_PAGE),
		cycle: async (page) => {
			await page.getByRole('link', { name: 'Customize' }).click();
			await page.waitForURL('**/customize/**');
			await drawn(page, FULL_PAGE);
			await page.getByRole('link', { name: 'Back' }).click();
			await page.waitForURL((url) => !url.pathname.includes('/customize/'));
			await drawn(page, FULL_PAGE);
		},
		picture: '.viewport canvas',
	},
	/** One open customizer: every fabric, both part toggles through the presets. */
	materials: {
		start: (page) => openPage(page, '/showcases/3d/customize/glam-velvet-sofa', FULL_PAGE),
		cycle: async (page) => {
			for (const preset of ['Modern', 'Minimal', 'Classic']) {
				await page.getByRole('button', { name: preset, exact: true }).click();
				await pause(page, 60);
			}
		},
		picture: '.viewport canvas',
	},
	/** One open customizer: accessories come and go with the presets. */
	accessories: {
		start: (page) => openPage(page, '/showcases/3d/customize/robot-expressive', FULL_PAGE),
		cycle: async (page) => {
			for (const preset of ['Adventurer', 'Party Robot', 'Sad Bot', 'Default']) {
				await page.getByRole('button', { name: preset, exact: true }).click();
				await pause(page, 60);
			}
		},
	},
	/** One open customizer: eight animation switches a cycle. */
	clips: {
		start: (page) => openPage(page, '/showcases/3d/customize/robot-expressive', FULL_PAGE),
		cycle: async (page) => {
			for (const clip of ['Walking', 'Running', 'Dance', 'Wave', 'Jump', 'ThumbsUp', 'Punch', 'Idle']) {
				await page.getByRole('button', { name: clip, exact: true }).click();
				await pause(page, 30);
			}
		},
	},
};

async function collected(page: Page, cdp: CDPSession) {
	for (let at = 0; at < 4; at++) {
		await cdp.send('HeapProfiler.collectGarbage');
		await pause(page, 150);
	}
	const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
	const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? 0;
	return {
		...(await page.evaluate(() => window.viewerMemory.held())),
		heapKb: Math.round(metric('JSHeapUsedSize') / 1024),
		listeners: metric('JSEventListeners'),
		nodes: metric('Nodes'),
	};
}

async function run(browser: Browser, { start, cycle, picture }: Scenario) {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 900 },
		reducedMotion: 'reduce',
		userAgent: USER_AGENT,
	});
	const style = { pid: 'P0', tid: 'T1', rid: 'R1', v: 1 };
	await context.addCookies([{ name: 'v10r_style', value: encodeURIComponent(JSON.stringify(style)), url: ORIGIN }]);
	await context.addInitScript(instrument);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await cdp.send('HeapProfiler.enable');
	const problems: string[] = [];
	page.on('pageerror', (error) => problems.push(error.message));
	page.on('console', (message) => {
		if (/context lost|too many active/i.test(message.text())) problems.push(message.text().slice(0, 120));
	});
	glbRequests = { finished: 0, cancelled: 0 };
	page.on('requestfinished', (request) => void (request.url().endsWith('.glb') && glbRequests.finished++));
	page.on('requestfailed', (request) => void (request.url().endsWith('.glb') && glbRequests.cancelled++));

	await start(page);
	for (let at = 0; at < WARMUP; at++) await cycle(page, at);
	const before = await collected(page, cdp);
	const loads = { ...glbRequests };
	const seen: Held[] = [];
	for (let at = 0; at < CYCLES; at++) {
		await cycle(page, at);
		seen.push(await page.evaluate(() => window.viewerMemory.held()));
	}
	const pixels = picture
		? await page.evaluate((selector) => {
				return [...document.querySelectorAll<HTMLCanvasElement>(selector)].filter((canvas) => {
					const gl = canvas.getContext('webgl2');
					return !gl || gl.isContextLost();
				}).length;
			}, picture)
		: undefined;
	const shot = picture ? await page.locator(picture).first().screenshot() : undefined;
	const after = await collected(page, cdp);
	await context.close();
	const highest = (key: keyof Held) => Math.max(...seen.map((held) => held[key]));
	const growth = (key: 'heapKb' | 'listeners' | 'nodes' | 'gpuMb' | 'bitmaps' | 'contexts') =>
		Math.round((after[key] - before[key]) * 10) / 10;
	return {
		contextsMade: after.contextsMade - before.contextsMade,
		heldContexts: `${before.contexts} -> peak ${highest('contexts')}`,
		heldGpuMb: `${before.gpuMb} -> peak ${highest('gpuMb')}`,
		heldBitmapMb: `${before.bitmapMb} -> peak ${highest('bitmapMb')}`,
		liveCanvasesLost: highest('liveCanvasesLost'),
		lostAtEnd: pixels,
		downloads: `${glbRequests.finished - loads.finished} finished, ${glbRequests.cancelled - loads.cancelled} cancelled`,
		growthAfterGc: {
			heapKbPerCycle: Math.round((growth('heapKb') / CYCLES) * 100) / 100,
			gpuMb: growth('gpuMb'),
			contexts: growth('contexts'),
			bitmaps: growth('bitmaps'),
			listeners: growth('listeners'),
			nodes: growth('nodes'),
		},
		picture: shot && createHash('sha256').update(shot).digest('hex').slice(0, 16),
		problems: [...new Set(problems)].map((text) => `${problems.filter((other) => other === text).length}× ${text}`),
	};
}

const browser = await chromium.launch({
	executablePath: CHROMIUM,
	// Compiled code counts as heap and grows for minutes: without the compilers, heap is what the page keeps.
	args: ['--enable-unsafe-swiftshader', '--js-flags=--no-sparkplug --no-maglev --no-turbofan'],
});
const report: Record<string, unknown> = {};
for (const [name, scenario] of Object.entries(SCENARIOS)) {
	if (ONLY && !ONLY.includes(name)) continue;
	report[name] = await run(browser, scenario);
	if (!args.includes('--json')) console.dir({ [name]: report[name] }, { depth: 4 });
}
await browser.close();
if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
