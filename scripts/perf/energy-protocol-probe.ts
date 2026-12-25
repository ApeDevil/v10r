/**
 * Energy protocol probe: the work a browser does in windows of fixed length and fixed input, at
 * rest, while a scene is unfolded, and under sustained motion, for one build or two in turn.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/energy-protocol-probe.ts [--origin http://localhost:4180] [--against http://localhost:4181 | --plant busy|timer] [--runs 5] [--only idle-scene] [--sustain 600] [--gpu] [--out results.json]
 *
 * Which numbers are work and which are energy, and how to take the second kind: energy-protocol/README.md.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { type Browser, type CDPSession, chromium, type Page } from 'playwright';
import {
	clicksIn,
	type EnergyWorkload,
	hottestCelsius,
	joulesBetween,
	readPackageEnergy,
	spreadOf,
	verdictOf,
	WORKLOADS,
} from './energy-protocol/windows.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ORIGIN = option('origin') ?? 'http://localhost:4180';
const AGAINST = option('against');
const PLANT = option('plant');
const RUNS = Number(option('runs') ?? 5);
const ONLY = option('only')?.split(',');
const OUT = option('out');
const SUSTAIN = Number(option('sustain') ?? 0);
const ON_GPU = args.includes('--gpu');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const SETTLE_MS = 6000;
const SEGMENTS = 6;

interface PlantedWork {
	everyMs: number;
	busyMs: number;
}
const PLANTS: Record<string, PlantedWork> = {
	busy: { everyMs: 100, busyMs: 5 },
	timer: { everyMs: 20, busyMs: 0 },
};
if (PLANT && !PLANTS[PLANT]) throw new Error(`--plant is one of ${Object.keys(PLANTS).join(', ')}`);

interface Side {
	origin: string;
	plant?: PlantedWork;
}
const SIDES: Record<string, Side> = {
	tested: { origin: ORIGIN },
	...(AGAINST ? { against: { origin: AGAINST } } : {}),
	...(PLANT ? { planted: { origin: ORIGIN, plant: PLANTS[PLANT] } } : {}),
};
for (const { origin } of Object.values(SIDES))
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');

interface PageWork {
	frames: number;
	draws: number;
	uploadBytes: number;
}

declare global {
	interface Window {
		energyWork: PageWork;
	}
}

function countWork() {
	const work: PageWork = { frames: 0, draws: 0, uploadBytes: 0 };
	window.energyWork = work;
	let lastFrame = -1;
	const request = window.requestAnimationFrame.bind(window);
	window.requestAnimationFrame = (callback) =>
		request((time) => {
			if (time !== lastFrame) work.frames++;
			lastFrame = time;
			callback(time);
		});
	const counted: Record<string, (values: unknown[]) => void> = {};
	for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
		counted[name] = () => work.draws++;
	for (const name of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D'])
		counted[name] = (values) => {
			for (const value of values) if (ArrayBuffer.isView(value)) work.uploadBytes += value.byteLength;
		};
	for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext]) {
		const calls = prototype as unknown as Record<string, (...values: unknown[]) => unknown>;
		for (const [name, count] of Object.entries(counted)) {
			const own = calls[name];
			calls[name] = function (this: unknown, ...values: unknown[]) {
				count(values);
				return own.apply(this, values);
			};
		}
	}
}

/** Voluntary context switches per thread: each is a thread that slept and has to be woken again. */
function sleepsOf(processes: readonly number[]) {
	const sleeps = new Map<string, number>();
	for (const process of processes) {
		try {
			for (const thread of readdirSync(`/proc/${process}/task`)) {
				const status = readFileSync(`/proc/${process}/task/${thread}/status`, 'utf8');
				sleeps.set(thread, Number(/^voluntary_ctxt_switches:\s+(\d+)/m.exec(status)?.[1] ?? 0));
			}
		} catch {}
	}
	return sleeps;
}

interface Opened {
	page: Page;
	cdp: CDPSession;
	system: CDPSession;
	requests: () => number;
}

async function reading({ page, cdp, system, requests }: Opened) {
	const { processInfo } = await system.send('SystemInfo.getProcessInfo');
	const { metrics } = await cdp.send('Performance.getMetrics');
	return {
		at: performance.now(),
		clock: new Date().toISOString(),
		processes: processInfo,
		sleeps: sleepsOf(processInfo.map(({ id }) => id)),
		metrics: Object.fromEntries(metrics.map(({ name, value }) => [name, value])),
		page: await page.evaluate(() => ({ ...window.energyWork })),
		requests: requests(),
		energy: readPackageEnergy(),
		celsius: hottestCelsius(),
	};
}
type Reading = Awaited<ReturnType<typeof reading>>;

function cpuMsBetween(from: Reading, to: Reading, type?: string) {
	const before = new Map(from.processes.map(({ id, cpuTime }) => [id, cpuTime]));
	return to.processes
		.filter((process) => !type || process.type.toLowerCase() === type)
		.reduce((sum, { id, cpuTime }) => sum + (cpuTime - (before.get(id) ?? 0)) * 1000, 0);
}

function workBetween(from: Reading, to: Reading) {
	const grown = (name: string) => to.metrics[name] - from.metrics[name];
	let wakeups = 0;
	for (const [thread, count] of to.sleeps) wakeups += count - (from.sleeps.get(thread) ?? 0);
	return {
		elapsedMs: to.at - from.at,
		browserCpuMs: cpuMsBetween(from, to),
		rendererCpuMs: cpuMsBetween(from, to, 'renderer'),
		gpuProcessCpuMs: cpuMsBetween(from, to, 'gpu'),
		mainThreadMs: grown('TaskDuration') * 1000,
		scriptMs: grown('ScriptDuration') * 1000,
		wakeups,
		frames: to.page.frames - from.page.frames,
		draws: to.page.draws - from.page.draws,
		uploadKb: (to.page.uploadBytes - from.page.uploadBytes) / 1024,
		styleRecalcs: grown('RecalcStyleCount'),
		layouts: grown('LayoutCount'),
		requests: to.requests - from.requests,
	};
}
type Work = ReturnType<typeof workBetween>;

async function opened(
	browser: Browser,
	{ path, storage = {} }: EnergyWorkload,
	{ origin, plant }: Side,
): Promise<Opened> {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 900 },
		reducedMotion: 'no-preference',
		userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
	});
	const style = encodeURIComponent(JSON.stringify({ pid: 'P0', tid: 'T1', rid: 'R1', v: 1 }));
	await context.addCookies([{ name: 'v10r_style', value: style, url: origin }]);
	await context.addInitScript(countWork);
	await context.addInitScript((entries) => {
		for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
	}, storage);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	const system = await browser.newBrowserCDPSession();
	await cdp.send('Performance.enable');
	let requests = 0;
	page.on('request', () => requests++);
	const answer = await page.goto(origin + path, { waitUntil: 'load' });
	if (!answer?.ok()) throw new Error(`${path} answered ${answer?.status()}`);
	if (plant)
		await page.evaluate(({ everyMs, busyMs }) => {
			setInterval(() => {
				const until = performance.now() + busyMs;
				while (performance.now() < until);
			}, everyMs);
		}, plant);
	return { page, cdp, system, requests: () => requests };
}

const until = (moment: number) =>
	new Promise((resolve) => setTimeout(resolve, Math.max(0, moment - performance.now())));

async function clickThrough(page: Page, { selectors, everyMs }: NonNullable<EnergyWorkload['clicks']>, times: number) {
	const start = performance.now();
	for (let time = 0; time < times; time++) {
		await until(start + time * everyMs);
		await page.evaluate(
			(selector) => {
				const target = document.querySelector<HTMLElement>(selector);
				if (!target) throw new Error(`nothing to click at ${selector}: the step before did not arrive`);
				target.click();
			},
			selectors[time % selectors.length],
		);
	}
}

const launched = () =>
	chromium.launch({
		executablePath: CHROMIUM,
		headless: !ON_GPU,
		args: ON_GPU ? [] : ['--enable-unsafe-swiftshader'],
	});

const lengthened = (workload: EnergyWorkload): EnergyWorkload =>
	SUSTAIN && workload.rhythm === 'sustained' ? { ...workload, seconds: SUSTAIN } : workload;

async function measuredWindow(workload: EnergyWorkload, side: Side) {
	const browser = await launched();
	try {
		const open = await opened(browser, workload, side);
		await open.page.waitForTimeout(SETTLE_MS);
		if (workload.clicks) {
			await clickThrough(open.page, workload.clicks, workload.clicks.selectors.length);
			await open.page.waitForTimeout(workload.clicks.everyMs);
		}
		await open.cdp.send('HeapProfiler.collectGarbage');
		const start = await reading(open);
		const marks = [start];
		const length = workload.seconds * 1000;
		if (workload.clicks) await clickThrough(open.page, workload.clicks, clicksIn(workload));
		else if (workload.rhythm === 'sustained')
			for (let segment = 1; segment < SEGMENTS; segment++) {
				await until(start.at + (length * segment) / SEGMENTS);
				marks.push(await reading(open));
			}
		await until(start.at + length);
		const end = await reading(open);
		marks.push(end);
		const work = workBetween(start, end);
		if (work.frames < (workload.leastFrameRate ?? 0) * workload.seconds)
			throw new Error(`${workload.path}: ${work.frames} frames in ${workload.seconds} s is not sustained motion`);
		return {
			from: start.clock,
			to: end.clock,
			work,
			cpuMsPerSegment: marks.slice(1).map((mark, at) => cpuMsBetween(marks[at], mark)),
			packageJoules: joulesBetween(start.energy, end.energy),
			celsius: { from: start.celsius, to: end.celsius },
		};
	} finally {
		await browser.close();
	}
}
type MeasuredWindow = Awaited<ReturnType<typeof measuredWindow>>;

async function conditions() {
	const browser = await launched();
	try {
		const system = await browser.newBrowserCDPSession();
		const { gpu } = await system.send('SystemInfo.getInfo');
		return {
			revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
			browser: `Chromium ${browser.version()}`,
			drawnBy: (gpu.auxAttributes as { glRenderer?: string } | undefined)?.glRenderer || 'not reported',
			processor: `${cpus().length} x ${cpus()[0]?.model}`,
			loadBefore: loadavg()[0],
			packageEnergyCounters: readPackageEnergy().map(({ name }) => name),
			temperatureReadable: hottestCelsius() !== null,
		};
	} finally {
		await browser.close();
	}
}

const rounded = (value: number) => Math.round(value * 10) / 10;
const METRICS: readonly (keyof Work)[] = [
	'elapsedMs',
	'browserCpuMs',
	'rendererCpuMs',
	'gpuProcessCpuMs',
	'mainThreadMs',
	'scriptMs',
	'wakeups',
	'frames',
	'draws',
	'uploadKb',
	'styleRecalcs',
	'layouts',
	'requests',
];

function printed(name: string, sides: Record<string, MeasuredWindow[]>) {
	const [[, tested], other] = Object.entries(sides);
	const rows = METRICS.map((metric) => {
		const cells: Record<string, string> = {};
		for (const [side, windows] of Object.entries(sides)) {
			const { median, min, max, variation } = spreadOf(windows.map(({ work }) => work[metric]));
			cells[side] = `${rounded(median)} [${rounded(min)}–${rounded(max)}] ±${rounded(variation)} %`;
		}
		if (other)
			cells['tested is'] = verdictOf(
				tested.map(({ work }) => work[metric]),
				other[1].map(({ work }) => work[metric]),
			);
		return [metric, cells];
	});
	console.log(`\n${name}: ${lengthened(WORKLOADS[name]).seconds} s windows, work (proxy), median [min–max] ±variation`);
	console.table(Object.fromEntries(rows));
	for (const [side, windows] of Object.entries(sides)) {
		const joules = windows.flatMap(({ packageJoules }) => packageJoules ?? []);
		console.log(
			`${side}, energy (hardware counter, whole processor): ${
				joules.length === windows.length ? `${rounded(spreadOf(joules).median)} J` : 'not measured'
			}`,
		);
	}
}

const report: Record<string, Record<string, MeasuredWindow[]>> = {};
const seen = await conditions();
console.log(seen);
const names = Object.keys(WORKLOADS).filter((name) => !ONLY || ONLY.includes(name));
for (const name of names) report[name] = Object.fromEntries(Object.keys(SIDES).map((side) => [side, []]));
for (let run = 0; run < RUNS; run++)
	for (const name of names) {
		const order = Object.entries(SIDES);
		for (const [side, target] of run % 2 ? order.reverse() : order)
			report[name][side].push(await measuredWindow(lengthened(WORKLOADS[name]), target));
	}
for (const name of names) printed(name, report[name]);
if (OUT) writeFileSync(OUT, `${JSON.stringify({ conditions: seen, windows: report }, null, '\t')}\n`);
