/**
 * Frontend activation probe: what a read-mostly page switches on in the browser after it hydrates,
 * and what that costs while a reader scrolls. For each path and viewport it records, on a cold and
 * a warm visit: requests and bytes by kind, the size of the inline hydration data, observers and
 * the targets they watch, event listeners by type, timers, JS heap after a forced collection, the
 * time from navigation to the last activation call; then it scrolls the page top to bottom in fixed
 * steps and records observer callbacks, script/style/layout time, DOM writes to visible and to
 * hidden elements, and the sequence of headings each table of contents marks as current (the
 * equivalence record). With `--poll` it also counts the
 * version checks over ten simulated minutes, with the tab visible and hidden.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/activation-probe.ts --origin http://localhost:4180 \
 *     [--paths /docs/system-abstraction] [--viewports 1440x900,390x844] [--runs 5] [--poll] [--json]
 *
 * Headless Chromium with SwiftShader and no CPU throttling: the milliseconds rank work against
 * each other; they are not a phone's. It refuses any origin but this machine.
 */
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const SCROLL_STEPS = 40;
const STEP_MS = 120;

const RECORDER = () => {
	const started = performance.now();
	const record = {
		intersection: 0,
		intersectionTargets: 0,
		intersectionCallbacks: 0,
		intersectionMs: 0,
		resize: 0,
		resizeTargets: 0,
		mutation: 0,
		listeners: {} as Record<string, number>,
		nonPassiveWheel: 0,
		timeouts: 0,
		intervals: 0,
		lastActivation: 0,
	};
	(window as unknown as { __activation: typeof record }).__activation = record;
	const mark = () => {
		record.lastActivation = performance.now() - started;
	};
	const NativeIntersection = window.IntersectionObserver;
	window.IntersectionObserver = class extends NativeIntersection {
		constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
			super((entries, observer) => {
				const at = performance.now();
				record.intersectionCallbacks += 1;
				callback(entries, observer);
				record.intersectionMs += performance.now() - at;
			}, options);
			record.intersection += 1;
			mark();
		}
		observe(target: Element) {
			record.intersectionTargets += 1;
			mark();
			super.observe(target);
		}
	};
	const NativeResize = window.ResizeObserver;
	window.ResizeObserver = class extends NativeResize {
		constructor(callback: ResizeObserverCallback) {
			super(callback);
			record.resize += 1;
			mark();
		}
		observe(target: Element, options?: ResizeObserverOptions) {
			record.resizeTargets += 1;
			super.observe(target, options);
		}
	};
	const NativeMutation = window.MutationObserver;
	window.MutationObserver = class extends NativeMutation {
		constructor(callback: MutationCallback) {
			super(callback);
			record.mutation += 1;
		}
	};
	const nativeAdd = EventTarget.prototype.addEventListener;
	EventTarget.prototype.addEventListener = function (type, listener, options) {
		record.listeners[type] = (record.listeners[type] ?? 0) + 1;
		if (type === 'wheel' && typeof options === 'object' && options?.passive === false) record.nonPassiveWheel += 1;
		if (document.readyState !== 'loading') mark();
		return nativeAdd.call(this, type, listener, options);
	};
	const nativeTimeout = window.setTimeout;
	window.setTimeout = ((handler: TimerHandler, timeout?: number, ...rest: unknown[]) => {
		record.timeouts += 1;
		return nativeTimeout(handler, timeout, ...rest);
	}) as typeof window.setTimeout;
	const nativeInterval = window.setInterval;
	window.setInterval = ((handler: TimerHandler, timeout?: number, ...rest: unknown[]) => {
		record.intervals += 1;
		return nativeInterval(handler, timeout, ...rest);
	}) as typeof window.setInterval;
};

type Activation = Awaited<ReturnType<typeof readActivation>>;

function readActivation(page: Page) {
	return page.evaluate(() => {
		const record = (window as unknown as { __activation: Record<string, unknown> }).__activation;
		return JSON.parse(JSON.stringify(record)) as {
			intersection: number;
			intersectionTargets: number;
			intersectionCallbacks: number;
			intersectionMs: number;
			resize: number;
			resizeTargets: number;
			mutation: number;
			listeners: Record<string, number>;
			nonPassiveWheel: number;
			timeouts: number;
			intervals: number;
			lastActivation: number;
		};
	});
}

interface Transfer {
	requests: number;
	bytes: number;
	byKind: Record<string, { requests: number; bytes: number }>;
}

function kindOf(url: string, type: string): string {
	if (url.includes('/_app/version.json')) return 'version';
	if (type === 'document') return 'document';
	if (type === 'script') return 'script';
	if (type === 'stylesheet') return 'style';
	if (type === 'font') return 'font';
	if (type === 'image') return 'image';
	return type === 'fetch' || type === 'xhr' ? 'data' : 'other';
}

async function recordTransfer(page: Page): Promise<() => Transfer> {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Network.enable');
	const pending = new Map<string, { url: string; type: string }>();
	const transfer: Transfer = { requests: 0, bytes: 0, byKind: {} };
	cdp.on('Network.requestWillBeSent', (event) =>
		pending.set(event.requestId, { url: event.request.url, type: (event.type ?? 'Other').toLowerCase() }),
	);
	cdp.on('Network.loadingFinished', (event) => {
		const request = pending.get(event.requestId);
		if (!request) return;
		const kind = kindOf(request.url, request.type);
		transfer.byKind[kind] ??= { requests: 0, bytes: 0 };
		const slot = transfer.byKind[kind];
		slot.requests += 1;
		slot.bytes += event.encodedDataLength;
		transfer.requests += 1;
		transfer.bytes += event.encodedDataLength;
	});
	return () => structuredClone(transfer);
}

type Session = Awaited<ReturnType<BrowserContext['newCDPSession']>>;

async function metrics(cdp: Session): Promise<Record<string, number>> {
	const { metrics: list } = await cdp.send('Performance.getMetrics');
	return Object.fromEntries(list.map((entry) => [entry.name, entry.value]));
}

async function heapAfterCollection(cdp: Session): Promise<number> {
	await cdp.send('HeapProfiler.collectGarbage');
	return (await metrics(cdp)).JSHeapUsedSize / 1024;
}

/** The headings each table of contents marks as current, in the order the reader meets them. */
function readCurrent(page: Page): Promise<{ aside: string; chips: string }> {
	return page.evaluate(() => ({
		aside: document.querySelector('.toc-desktop li.active a')?.getAttribute('href')?.slice(1) ?? '',
		chips: document.querySelector('.nav-chip[aria-current="true"]')?.getAttribute('data-section') ?? '',
	}));
}

async function scrollThrough(page: Page, cdp: Session) {
	const before = await metrics(cdp);
	const activationBefore = await readActivation(page);
	await page.evaluate(() => {
		const writes = { visible: 0, hidden: 0 };
		(window as unknown as { __writes: typeof writes }).__writes = writes;
		new MutationObserver((records) => {
			for (const record of records) {
				const target = record.target as Element;
				if (target.checkVisibility?.()) writes.visible += 1;
				else writes.hidden += 1;
			}
		}).observe(document.body, { attributes: true, subtree: true, childList: true, characterData: true });
	});
	const asideSequence: string[] = [];
	const chipSequence: string[] = [];
	const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
	for (let step = 1; step <= SCROLL_STEPS; step += 1) {
		await page.evaluate(
			(top) => window.scrollTo({ top, behavior: 'instant' }),
			Math.round((height * step) / SCROLL_STEPS),
		);
		await page.waitForTimeout(STEP_MS);
		const current = await readCurrent(page);
		if (asideSequence.at(-1) !== current.aside) asideSequence.push(current.aside);
		if (chipSequence.at(-1) !== current.chips) chipSequence.push(current.chips);
	}
	const after = await metrics(cdp);
	const writes = await page.evaluate(
		() => (window as unknown as { __writes: { visible: number; hidden: number } }).__writes,
	);
	const activationAfter = await readActivation(page);
	const delta = (name: string) => (after[name] ?? 0) - (before[name] ?? 0);
	return {
		taskMs: delta('TaskDuration') * 1000,
		scriptMs: delta('ScriptDuration') * 1000,
		styleMs: delta('RecalcStyleDuration') * 1000,
		layoutMs: delta('LayoutDuration') * 1000,
		styleCount: delta('RecalcStyleCount'),
		layoutCount: delta('LayoutCount'),
		intersectionCallbacks: activationAfter.intersectionCallbacks - activationBefore.intersectionCallbacks,
		intersectionMs: activationAfter.intersectionMs - activationBefore.intersectionMs,
		visibleWrites: writes.visible,
		hiddenWrites: writes.hidden,
		asideSequence,
		chipSequence,
	};
}

async function visit(page: Page, url: string, settle: number) {
	const transfer = await recordTransfer(page);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Performance.enable');
	const response = await page.goto(url, { waitUntil: 'load' });
	const html = (await response?.text()) ?? '';
	await page.waitForTimeout(settle);
	const inlineData = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
		.map((match) => match[1])
		.filter((body) => body.includes('__sveltekit'))
		.reduce((sum, body) => sum + Buffer.byteLength(body), 0);
	const activation = await readActivation(page);
	const heapKb = await heapAfterCollection(cdp);
	const nodes = await page.evaluate(() => document.getElementsByTagName('*').length);
	const settled = transfer();
	const scroll = await scrollThrough(page, cdp);
	await cdp.detach();
	return {
		transfer: settled,
		documentBytes: Buffer.byteLength(html),
		inlineDataBytes: inlineData,
		activation,
		heapKb,
		nodes,
		scroll,
	};
}

/** Steps the page's clock a minute at a time, so a check's response can schedule the next one. */
async function runMinutes(page: Page, minutes: number) {
	for (let minute = 0; minute < minutes; minute += 1) {
		await page.clock.runFor(60_000);
		await page.waitForTimeout(150);
	}
}

/** Version checks over ten simulated minutes, visible and then with the tab reported hidden. */
async function versionPolls(context: BrowserContext, url: string) {
	const page = await context.newPage();
	let checks = 0;
	await page.route('**/_app/version.json', (route) => {
		checks += 1;
		return route.continue();
	});
	await page.clock.install();
	await page.goto(url, { waitUntil: 'load' });
	await runMinutes(page, 10);
	const visible = checks;
	checks = 0;
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
		document.dispatchEvent(new Event('visibilitychange'));
	});
	await runMinutes(page, 10);
	const hidden = checks;
	await page.close();
	return { visiblePer10Min: visible, hiddenPer10Min: hidden };
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function launch(): Promise<Browser> {
	return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
}

type Sample = Awaited<ReturnType<typeof visit>>;

function summarize(samples: Sample[]) {
	const pick = (read: (sample: Sample) => number) => median(samples.map(read));
	const first = samples[0];
	return {
		requests: pick((s) => s.transfer.requests),
		transferKb: pick((s) => s.transfer.bytes) / 1024,
		scriptRequests: pick((s) => s.transfer.byKind.script?.requests ?? 0),
		scriptKb: pick((s) => s.transfer.byKind.script?.bytes ?? 0) / 1024,
		documentKb: pick((s) => s.documentBytes) / 1024,
		inlineDataKb: pick((s) => s.inlineDataBytes) / 1024,
		lastActivationMs: pick((s) => s.activation.lastActivation),
		heapKb: pick((s) => s.heapKb),
		nodes: pick((s) => s.nodes),
		activation: first.activation as Activation,
		scrollTaskMs: pick((s) => s.scroll.taskMs),
		scrollScriptMs: pick((s) => s.scroll.scriptMs),
		scrollStyleMs: pick((s) => s.scroll.styleMs),
		scrollLayoutMs: pick((s) => s.scroll.layoutMs),
		scrollStyleCount: pick((s) => s.scroll.styleCount),
		scrollLayoutCount: pick((s) => s.scroll.layoutCount),
		scrollIntersectionCallbacks: pick((s) => s.scroll.intersectionCallbacks),
		scrollIntersectionMs: pick((s) => s.scroll.intersectionMs),
		scrollVisibleWrites: pick((s) => s.scroll.visibleWrites),
		scrollHiddenWrites: pick((s) => s.scroll.hiddenWrites),
		asideSequence: first.scroll.asideSequence,
		chipSequence: first.scroll.chipSequence,
		sequencesStable: samples.every(
			(s) =>
				s.scroll.asideSequence.join() === first.scroll.asideSequence.join() &&
				s.scroll.chipSequence.join() === first.scroll.chipSequence.join(),
		),
	};
}

async function main() {
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const runs = Number(argument('runs') ?? 5);
	const settle = Number(argument('settle') ?? 2500);
	const paths = (argument('paths') ?? '/docs/system-abstraction').split(',');
	const viewports = (argument('viewports') ?? '1440x900,390x844').split(',');
	const browser = await launch();
	const report: Record<string, unknown> = {};
	for (const path of paths)
		for (const viewport of viewports) {
			const [width, height] = viewport.split('x').map(Number);
			const cold: Sample[] = [];
			const warm: Sample[] = [];
			for (let run = 0; run < runs; run += 1) {
				const context = await browser.newContext({ viewport: { width, height }, userAgent: BROWSER_UA });
				await context.addInitScript(RECORDER);
				const page = await context.newPage();
				cold.push(await visit(page, origin + path, settle));
				warm.push(await visit(page, origin + path, settle));
				await context.close();
			}
			const entry: Record<string, unknown> = { cold: summarize(cold), warm: summarize(warm) };
			if (process.argv.includes('--poll')) {
				const context = await browser.newContext({ viewport: { width, height }, userAgent: BROWSER_UA });
				entry.versionPolls = await versionPolls(context, origin + path);
				await context.close();
			}
			report[`${path} ${viewport}`] = entry;
		}
	await browser.close();
	if (process.argv.includes('--json')) {
		console.log(JSON.stringify({ runs, report }, null, 2));
		return;
	}
	for (const [key, entry] of Object.entries(report)) {
		console.log(`\n## ${key} (${runs} runs, medians)`);
		const {
			cold,
			warm,
			versionPolls: polls,
		} = entry as {
			cold: ReturnType<typeof summarize>;
			warm: ReturnType<typeof summarize>;
			versionPolls?: unknown;
		};
		for (const [visitName, row] of [
			['cold', cold],
			['warm', warm],
		] as const) {
			const a = row.activation;
			console.log(
				`${visitName}: ${row.requests} req ${row.transferKb.toFixed(1)} KB (script ${row.scriptRequests}/${row.scriptKb.toFixed(1)} KB), doc ${row.documentKb.toFixed(1)} KB, inline data ${row.inlineDataKb.toFixed(1)} KB; last activation ${row.lastActivationMs.toFixed(0)} ms; heap ${row.heapKb.toFixed(0)} KB; nodes ${row.nodes}`,
			);
			console.log(
				`  observers: IO ${a.intersection} (${a.intersectionTargets} targets), RO ${a.resize} (${a.resizeTargets}), MO ${a.mutation}; non-passive wheel ${a.nonPassiveWheel}; timeouts ${a.timeouts}, intervals ${a.intervals}; listeners ${JSON.stringify(a.listeners)}`,
			);
			console.log(
				`  scroll: task ${row.scrollTaskMs.toFixed(1)} ms, script ${row.scrollScriptMs.toFixed(1)}, style ${row.scrollStyleMs.toFixed(1)} (${row.scrollStyleCount}), layout ${row.scrollLayoutMs.toFixed(1)} (${row.scrollLayoutCount}), IO callbacks ${row.scrollIntersectionCallbacks} (${row.scrollIntersectionMs.toFixed(1)} ms), DOM writes visible ${row.scrollVisibleWrites} hidden ${row.scrollHiddenWrites}, sequences stable ${row.sequencesStable}`,
			);
			console.log(`  aside: ${row.asideSequence.join(' > ')}`);
			console.log(`  chips: ${row.chipSequence.join(' > ')}`);
		}
		if (polls) console.log(`version polls: ${JSON.stringify(polls)}`);
	}
}

await main();
