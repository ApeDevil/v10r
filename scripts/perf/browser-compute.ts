/**
 * Browser computation probe: where a page's main-thread time goes in a real Chromium, attributed
 * from a performance trace by self time (script, style, layout, paint, parse, other), with long
 * tasks, DOM size and JS heap, for a cold load (new profile) and a warm one (same profile,
 * second visit), at a fixed viewport.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/browser-compute.ts --origin http://localhost:4180 \
 *     [--runs 5] [--paths /,/cost-efficiency,/ontology] [--viewport 1440x900] [--reduced-motion] [--sidebar-width 240] [--json]
 *
 * `--sidebar-width` sets the shell's width cookie before the first visit, as a reader who once
 * resized the sidebar has it; without it the probe sees a first-time reader's shell.
 *
 * Headless Chromium rasterizes with SwiftShader on the CPU: paint and raster time here is CPU
 * rendering, never a real GPU's. No CPU throttling, so the numbers rank work against each other;
 * they are not a phone's milliseconds. It refuses any origin but this machine.
 */
import { type Browser, chromium, type Page } from 'playwright';

interface TraceEvent {
	name: string;
	ph: string;
	ts: number;
	dur?: number;
	pid: number;
	tid: number;
	args?: { name?: string; data?: { frame?: string } };
}

type Bucket = 'script' | 'style' | 'layout' | 'paint' | 'parse' | 'gc' | 'other';

const BUCKET: Record<string, Bucket> = {
	EvaluateScript: 'script',
	FunctionCall: 'script',
	'v8.compile': 'script',
	'v8.compileModule': 'script',
	'v8.evaluateModule': 'script',
	'v8.produceModuleCache': 'script',
	'v8.produceCache': 'script',
	CompileScript: 'script',
	CompileCode: 'script',
	TimerFire: 'script',
	EventDispatch: 'script',
	RunMicrotasks: 'script',
	FireAnimationFrame: 'script',
	FireIdleCallback: 'script',
	'V8.Execute': 'script',
	UpdateLayoutTree: 'style',
	RecalculateStyles: 'style',
	ScheduleStyleRecalculation: 'style',
	ParseAuthorStyleSheet: 'style',
	Layout: 'layout',
	UpdateLayerTree: 'paint',
	PrePaint: 'paint',
	Paint: 'paint',
	PaintImage: 'paint',
	Layerize: 'paint',
	Commit: 'paint',
	CompositeLayers: 'paint',
	ParseHTML: 'parse',
	MinorGC: 'gc',
	MajorGC: 'gc',
	'V8.GC_SCAVENGER': 'gc',
	'BlinkGC.AtomicPhase': 'gc',
};

interface Sample {
	path: string;
	visit: 'cold' | 'warm';
	fcp: number;
	main: Record<Bucket | 'total', number>;
	raster: number;
	longTasks: number;
	longestTask: number;
	nodes: number;
	heapKb: number;
	layoutCount: number;
	styleCount: number;
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

const ms = (micros: number) => micros / 1000;

/** Self time per bucket on the renderer's main thread, plus raster workers and long tasks. */
function attribute(events: TraceEvent[]): Pick<Sample, 'main' | 'raster' | 'longTasks' | 'longestTask'> {
	const threadNames = new Map<string, string>();
	for (const event of events)
		if (event.ph === 'M' && event.name === 'thread_name')
			threadNames.set(`${event.pid}:${event.tid}`, event.args?.name ?? '');
	const mainThreads = new Set([...threadNames].filter(([, name]) => name === 'CrRendererMain').map(([key]) => key));
	const main: Sample['main'] = { script: 0, style: 0, layout: 0, paint: 0, parse: 0, gc: 0, other: 0, total: 0 };
	let raster = 0;
	let longTasks = 0;
	let longestTask = 0;
	const byThread = new Map<string, TraceEvent[]>();
	for (const event of events) {
		if (event.ph !== 'X' || event.dur === undefined) continue;
		const key = `${event.pid}:${event.tid}`;
		const name = threadNames.get(key) ?? '';
		if (name.startsWith('CompositorTileWorker') && event.name === 'RasterTask') raster += event.dur;
		if (!mainThreads.has(key)) continue;
		byThread.set(key, [...(byThread.get(key) ?? []), event]);
	}
	for (const list of byThread.values()) {
		list.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
		const stack: { end: number; bucket: Bucket; self: number }[] = [];
		const close = (until: number) => {
			while (stack.length > 0 && stack[stack.length - 1].end <= until) {
				const done = stack.pop();
				if (done) main[done.bucket] += Math.max(0, done.self);
			}
		};
		for (const event of list) {
			const dur = event.dur ?? 0;
			close(event.ts);
			if (stack.length === 0 && event.name === 'RunTask') {
				main.total += dur;
				if (dur > 50_000) longTasks += 1;
				longestTask = Math.max(longestTask, dur);
			}
			const parent = stack[stack.length - 1];
			if (parent) parent.self -= dur;
			const bucket = BUCKET[event.name] ?? parent?.bucket ?? 'other';
			stack.push({ end: event.ts + dur, bucket, self: dur });
		}
		close(Number.POSITIVE_INFINITY);
	}
	const rounded = Object.fromEntries(Object.entries(main).map(([key, value]) => [key, ms(value)])) as Sample['main'];
	return { main: rounded, raster: ms(raster), longTasks, longestTask: ms(longestTask) };
}

const CATEGORIES = [
	'devtools.timeline',
	'disabled-by-default-devtools.timeline',
	'v8.execute',
	'v8',
	'blink',
	'cc',
	'toplevel',
	'disabled-by-default-v8.gc',
];

async function visit(
	browser: Browser,
	page: Page,
	url: string,
	settleMs: number,
): Promise<Omit<Sample, 'path' | 'visit'>> {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Performance.enable');
	await browser.startTracing(page, { categories: CATEGORIES });
	await page.goto(url, { waitUntil: 'load' });
	await page.waitForTimeout(settleMs);
	const buffer = await browser.stopTracing();
	const { metrics } = await cdp.send('Performance.getMetrics');
	const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? 0;
	const fcp = await page.evaluate(
		() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Number.NaN,
	);
	const nodes = await page.evaluate(() => {
		const walker = document.createTreeWalker(document, NodeFilter.SHOW_ALL);
		let count = 0;
		while (walker.nextNode()) count += 1;
		return count;
	});
	const trace = JSON.parse(buffer.toString()) as { traceEvents: TraceEvent[] };
	await cdp.detach();
	return {
		fcp,
		...attribute(trace.traceEvents),
		nodes,
		heapKb: metric('JSHeapUsedSize') / 1024,
		layoutCount: metric('LayoutCount'),
		styleCount: metric('RecalcStyleCount'),
	};
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarize(samples: Sample[]) {
	const keys = new Map<string, Sample[]>();
	for (const sample of samples)
		keys.set(`${sample.path} ${sample.visit}`, [...(keys.get(`${sample.path} ${sample.visit}`) ?? []), sample]);
	return [...keys].map(([key, group]) => {
		const pick = (read: (sample: Sample) => number) => {
			const values = group.map(read);
			return { median: median(values), min: Math.min(...values), max: Math.max(...values) };
		};
		return {
			key,
			n: group.length,
			fcp: pick((s) => s.fcp),
			total: pick((s) => s.main.total),
			script: pick((s) => s.main.script),
			style: pick((s) => s.main.style),
			layout: pick((s) => s.main.layout),
			paint: pick((s) => s.main.paint),
			parse: pick((s) => s.main.parse),
			gc: pick((s) => s.main.gc),
			other: pick((s) => s.main.other),
			raster: pick((s) => s.raster),
			longTasks: pick((s) => s.longTasks),
			longestTask: pick((s) => s.longestTask),
			nodes: pick((s) => s.nodes),
			heapKb: pick((s) => s.heapKb),
			layoutCount: pick((s) => s.layoutCount),
			styleCount: pick((s) => s.styleCount),
		};
	});
}

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function launch(): Promise<Browser> {
	return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
}

async function main() {
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const runs = Number(argument('runs') ?? 5);
	const paths = (argument('paths') ?? '/,/cost-efficiency,/ontology').split(',');
	const [width, height] = (argument('viewport') ?? '1440x900').split('x').map(Number);
	const settle = Number(argument('settle') ?? 2500);
	const reducedMotion = process.argv.includes('--reduced-motion') ? 'reduce' : 'no-preference';
	const sidebarWidth = argument('sidebar-width');
	const browser = await launch();
	const samples: Sample[] = [];
	for (let run = 0; run < runs; run += 1)
		for (const path of paths) {
			const context = await browser.newContext({ viewport: { width, height }, userAgent: BROWSER_UA, reducedMotion });
			if (sidebarWidth) await context.addCookies([{ name: 'sidebar-width', value: sidebarWidth, url: origin }]);
			const page = await context.newPage();
			samples.push({ path, visit: 'cold', ...(await visit(browser, page, origin + path, settle)) });
			samples.push({ path, visit: 'warm', ...(await visit(browser, page, origin + path, settle)) });
			await context.close();
		}
	await browser.close();
	const summary = summarize(samples);
	if (process.argv.includes('--json')) {
		console.log(
			JSON.stringify({ viewport: `${width}x${height}`, reducedMotion, sidebarWidth, runs, summary }, null, 2),
		);
		return;
	}
	const cell = (value: { median: number; min: number; max: number }, digits = 0) =>
		`${value.median.toFixed(digits)} (${value.min.toFixed(digits)}–${value.max.toFixed(digits)})`;
	console.log(
		`viewport ${width}x${height}, reduced motion ${reducedMotion}, sidebar cookie ${sidebarWidth ?? 'none'}, ${runs} runs, medians (min–max), ms`,
	);
	console.log(
		'| Workload | FCP | Main total | Script | Style | Layout | Paint | Parse | GC | Raster (CPU) | Long tasks | Nodes | Heap KB |',
	);
	console.log('|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
	for (const row of summary)
		console.log(
			`| ${row.key} | ${cell(row.fcp)} | ${cell(row.total)} | ${cell(row.script)} | ${cell(row.style)} | ${cell(row.layout)} | ${cell(row.paint)} | ${cell(row.parse)} | ${cell(row.gc)} | ${cell(row.raster)} | ${cell(row.longTasks)} | ${row.nodes.median} | ${row.heapKb.median.toFixed(0)} |`,
		);
}

await main();
