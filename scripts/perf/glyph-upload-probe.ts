/**
 * Glyph upload probe: what the product browser's WebGL stage (the shared `GlyphCanvas`) hands the
 * graphics API per picture, read from a production build served by `serve-build-output.ts`.
 *
 * It runs the ambient motion, a transition there and back, a turn of the view and a resize, with
 * motion on and off, and records per picture the buffer upload calls and the bytes passed to
 * `bufferData`/`bufferSubData`. Every upload is mirrored, so after each picture the probe also
 * checks the drawn range of each vertex buffer against the array the page uploads it from
 * (`picturesDiverged` must be 0) and hashes it (`vertexData`). A canvas screenshot hash after each
 * scenario (`finalPicture`) compares two builds at rest; `--pictures <dir>` writes those pictures.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/glyph-upload-probe.ts [--origin http://localhost:4180] [--json]
 *
 * Serve with `.env.placeholder`, `VERCEL=1` and `VERCEL_ENV=production`. Pictures follow real time,
 * so counts differ from run to run; compare per-picture figures. Bytes are bytes passed to API
 * calls in headless Chromium with SwiftShader: not GPU time, bus traffic, or what a driver does
 * with a call on real hardware.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const PICTURES = option('pictures');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const USER_AGENT =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const PATH = '/showcases/3d/product-browser/heat-pump';
const STEP_MS = 16;

interface Picture {
	calls: number;
	bytes: number;
	vertices: number;
	hash: string;
	/** Whether what the buffers hold differs from the arrays the page uploaded them from. */
	diverged: boolean;
}

declare global {
	interface Window {
		glyphUploads: { pictures: Picture[]; mark: () => number };
	}
}

function instrument() {
	const pictures: Picture[] = [];
	const mirrors = new Map<WebGLBuffer, { bytes: Uint8Array; components: number; source?: ArrayBufferView }>();
	const bound = new WeakMap<object, WebGLBuffer | null>();
	let calls = 0;
	let bytes = 0;
	let pending: { vertices: number } | undefined;
	const view = (data: ArrayBufferView) => new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	const hash = (vertices: number) => {
		let value = 0x811c9dc5;
		for (const mirror of mirrors.values()) {
			if (!mirror.components) continue;
			const end = Math.min(mirror.bytes.length, vertices * mirror.components * 4);
			for (let at = 0; at < end; at++) value = Math.imul(value ^ mirror.bytes[at], 16777619);
		}
		return (value >>> 0).toString(16).padStart(8, '0');
	};
	const diverged = (vertices: number) => {
		for (const mirror of mirrors.values()) {
			if (!mirror.components || !mirror.source) continue;
			const live = view(mirror.source);
			const end = Math.min(mirror.bytes.length, vertices * mirror.components * 4);
			for (let at = 0; at < end; at++) if (live[at] !== mirror.bytes[at]) return true;
		}
		return false;
	};
	const close = () => {
		if (!pending) return;
		const { vertices } = pending;
		pictures.push({ calls, bytes, vertices, hash: hash(vertices), diverged: diverged(vertices) });
		calls = bytes = 0;
		pending = undefined;
	};
	window.glyphUploads = { pictures, mark: () => pictures.length };
	for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
		const prototype = context?.prototype as unknown as Record<string, (...values: never[]) => unknown>;
		if (!prototype) continue;
		const wrap = (name: string, before: (gl: WebGLRenderingContext, values: never[]) => void) => {
			const own = prototype[name];
			prototype[name] = function (this: WebGLRenderingContext, ...values: never[]) {
				const result = own.apply(this, values);
				before(this, values);
				return result;
			};
		};
		wrap('bindBuffer', (gl, [target, buffer]: never[]) => {
			if (target === gl.ARRAY_BUFFER) bound.set(gl, buffer);
		});
		wrap('bufferData', (gl, [target, data]: never[]) => {
			const buffer = bound.get(gl);
			if (target !== gl.ARRAY_BUFFER || !buffer) return;
			const source = typeof data === 'number' ? new Uint8Array(data) : view(data as ArrayBufferView).slice();
			mirrors.set(buffer, {
				bytes: source,
				components: mirrors.get(buffer)?.components ?? 0,
				source: typeof data === 'number' ? undefined : (data as ArrayBufferView),
			});
			calls++;
			bytes += source.byteLength;
		});
		wrap('bufferSubData', (gl, [target, offset, data, start, length]: never[]) => {
			const buffer = bound.get(gl);
			const mirror = buffer ? mirrors.get(buffer) : undefined;
			if (target !== gl.ARRAY_BUFFER || !mirror) return;
			const source = data as ArrayBufferView & { BYTES_PER_ELEMENT?: number };
			const size = source.BYTES_PER_ELEMENT ?? 1;
			const all = view(source);
			const from = ((start as number | undefined) ?? 0) * size;
			const count = length === undefined || length === 0 ? all.byteLength - from : (length as number) * size;
			mirror.bytes.set(all.subarray(from, from + count), offset as number);
			calls++;
			bytes += count;
		});
		wrap('vertexAttribPointer', (gl, [, components]: never[]) => {
			const buffer = bound.get(gl);
			const mirror = buffer ? mirrors.get(buffer) : undefined;
			if (mirror) mirror.components = components as number;
		});
		wrap('drawArrays', (_gl, [, first, count]: never[]) => {
			if (!pending) {
				pending = { vertices: 0 };
				queueMicrotask(close);
			}
			pending.vertices = Math.max(pending.vertices, (first as number) + (count as number));
		});
	}
}

const step = (page: Page, ms: number) => page.waitForTimeout(ms);

const settled = (page: Page) =>
	page.waitForFunction(
		() => document.querySelector<HTMLElement>('[data-testid="product-stage"]')?.dataset.moving === 'false',
		null,
		{ timeout: 15_000 },
	);

const SCENARIOS: Record<string, (page: Page) => Promise<unknown>> = {
	ambient: (page) => step(page, 6000),
	transition: async (page) => {
		await page.locator('a[data-class]').first().click();
		await step(page, 200);
		await settled(page);
		await step(page, 1000);
		await page.goBack();
		await step(page, 200);
		await settled(page);
		await step(page, 1000);
	},
	turn: async (page) => {
		await page
			.locator('[data-testid="product-stage"] canvas')
			.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		// A press on a glyph's link would start a link drag, not a turn: find bare stage.
		const point = await page.evaluate(() => {
			const box = document.querySelector('[data-testid="product-stage"] canvas')?.getBoundingClientRect();
			if (!box) return undefined;
			for (let y = box.top + 10; y < box.bottom; y += 10)
				for (let x = box.left + 10; x < box.left + box.width / 2; x += 10)
					if (!document.elementFromPoint(x, y)?.closest('a, button')) return { x, y };
		});
		if (!point) throw new Error('no bare stage to press');
		const { x, y } = point;
		await page.mouse.move(x, y);
		await page.mouse.down();
		for (let at = 0; at < 30; at++) {
			await page.mouse.move(x + at * 6, y);
			await step(page, STEP_MS);
		}
		await page.mouse.up();
		await step(page, 2000);
	},
	resize: async (page) => {
		await page.setViewportSize({ width: 1100, height: 900 });
		await step(page, 1500);
		await page.setViewportSize({ width: 1280, height: 900 });
		await step(page, 1500);
	},
};

async function run(motion: 'on' | 'off') {
	const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
	const context = await browser.newContext({
		viewport: { width: 1280, height: 900 },
		reducedMotion: 'no-preference',
		userAgent: USER_AGENT,
	});
	const style = { pid: 'P0', tid: 'T1', rid: 'R1', v: 1 };
	await context.addCookies([{ name: 'v10r_style', value: encodeURIComponent(JSON.stringify(style)), url: ORIGIN }]);
	await context.addInitScript(instrument);
	await context.addInitScript((value) => {
		localStorage.setItem('product-browser-render', '3d');
		localStorage.setItem('product-browser-motion', value);
	}, motion);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	const script = async () => {
		const { metrics } = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] };
		return (metrics.find((metric) => metric.name === 'ScriptDuration')?.value ?? 0) * 1000;
	};
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.goto(ORIGIN + PATH, { waitUntil: 'load' });
	await page.waitForSelector('[data-testid="product-stage"][data-backend="webgl"]', { timeout: 30_000 });
	await step(page, 1000);
	const report: Record<string, unknown> = {};
	for (const [name, scenario] of Object.entries(SCENARIOS)) {
		if (motion === 'off' && name === 'ambient') continue;
		const from = await page.evaluate(() => window.glyphUploads.mark());
		const before = await script();
		await scenario(page);
		const scriptMs = (await script()) - before;
		const pictures = await page.evaluate((at) => window.glyphUploads.pictures.slice(at), from);
		const canvas = page.locator('[data-testid="product-stage"] canvas');
		const png = await canvas.screenshot();
		if (PICTURES) writeFileSync(`${PICTURES}/${motion}-${name}.png`, png);
		const bytes = pictures.reduce((sum, picture) => sum + picture.bytes, 0);
		const calls = pictures.reduce((sum, picture) => sum + picture.calls, 0);
		report[name] = {
			pictures: pictures.length,
			uploadCalls: calls,
			uploadKb: Math.round(bytes / 102.4) / 10,
			kbPerPicture: pictures.length ? Math.round(bytes / pictures.length / 102.4) / 10 : 0,
			maxKbPerPicture: Math.round(Math.max(0, ...pictures.map((picture) => picture.bytes)) / 102.4) / 10,
			maxCallsPerPicture: Math.max(0, ...pictures.map((picture) => picture.calls)),
			picturesWithoutUpload: pictures.filter((picture) => picture.calls === 0).length,
			picturesDiverged: pictures.filter((picture) => picture.diverged).length,
			scriptMs: Math.round(scriptMs),
			vertexData: createHash('sha256')
				.update(pictures.map((picture) => `${picture.vertices}:${picture.hash}`).join(','))
				.digest('hex')
				.slice(0, 16),
			finalPicture: createHash('sha256').update(png).digest('hex').slice(0, 16),
		};
	}
	report.errors = errors;
	await browser.close();
	return report;
}

const report = { 'motion on': await run('on'), 'motion off': await run('off') };
if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
else
	for (const [name, scenarios] of Object.entries(report)) {
		console.log(`\n${name}`);
		console.table(scenarios);
	}
