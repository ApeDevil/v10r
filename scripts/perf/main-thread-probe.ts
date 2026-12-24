/**
 * Main-thread probe: does one busy interaction keep the page answering input?
 *
 * The interaction is the boundary comparison on `/showcases/wasm`. Under a fixed CPU throttle it
 * starts a run while keys keep arriving, and records tasks above 50 ms, how long each key waited
 * for its handler, the time from key to the next presented frame against 16 ms, and whether the
 * run completed with matching results. An idle control sends the same keys with nothing running.
 * It then leaves the page in the middle of a run and records the main-thread work and the workers
 * that outlive it.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/main-thread-probe.ts --origin http://localhost:4180 \
 *     [--runs 5] [--throttle 4] [--profile] [--json]
 *
 * The throttle slows the page's main thread only: a worker runs at the machine's full speed, so
 * completion times do not stand for a slow phone. Headless Chromium; it refuses any origin but
 * this machine.
 */
import { type Browser, chromium, type Page } from 'playwright';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const FRAME_MS = 16;
const KEY_EVERY_MS = 25;
const IDLE_WINDOW_MS = 1000;
const LEAVE_AFTER_MS = 60;
const AFTER_LEAVING_MS = 1000;
const RUN_BUTTON = '#wasm-boundary .demo button';
const RESULTS = '#wasm-boundary .lane-value';

interface Recorded {
	tasks: number[];
	delays: number[];
	feedback: number[];
}

type RecorderWindow = Window & { __mainThread: Recorded };

const RECORDER = () => {
	const recorded: Recorded = { tasks: [], delays: [], feedback: [] };
	(window as unknown as RecorderWindow).__mainThread = recorded;
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) recorded.tasks.push(entry.duration);
	}).observe({ type: 'longtask' });
	window.addEventListener(
		'keydown',
		(event) => {
			recorded.delays.push(performance.now() - event.timeStamp);
			requestAnimationFrame(() => {
				const { port1, port2 } = new MessageChannel();
				port1.onmessage = () => {
					recorded.feedback.push(performance.now() - event.timeStamp);
					port1.close();
				};
				port2.postMessage(null);
			});
		},
		{ capture: true },
	);
};

const options = new Map<string, string>();
const flags = new Set<string>();
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 1) {
	const name = args[i].replace(/^--/, '');
	if (args[i + 1] && !args[i + 1].startsWith('--')) options.set(name, args[++i]);
	else flags.add(name);
}
const origin = options.get('origin') ?? 'http://localhost:4180';
if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) {
	throw new Error(`Refusing ${origin}: this probe runs against this machine only.`);
}
const runs = Number(options.get('runs') ?? 5);
const throttle = Number(options.get('throttle') ?? 4);

type Session = Awaited<ReturnType<ReturnType<Page['context']>['newCDPSession']>>;

async function openShowcase(browser: Browser): Promise<{ page: Page; cdp: Session }> {
	const context = await browser.newContext({ userAgent: BROWSER_UA, viewport: { width: 1280, height: 900 } });
	const page = await context.newPage();
	await page.addInitScript(RECORDER);
	await page.goto(`${origin}/showcases/wasm`, { waitUntil: 'load' });
	await page.locator(RUN_BUTTON).scrollIntoViewIfNeeded();
	await page.waitForTimeout(1500);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
	await page.waitForTimeout(300);
	return { page, cdp };
}

function typeWhile(cdp: Session): () => Promise<void> {
	const sent: Promise<unknown>[] = [];
	const timer = setInterval(() => {
		sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F20' }));
		sent.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F20' }));
	}, KEY_EVERY_MS);
	return async () => {
		clearInterval(timer);
		await Promise.all(sent);
	};
}

function reset(page: Page): Promise<void> {
	return page.evaluate(() => {
		const recorded = (window as unknown as RecorderWindow).__mainThread;
		recorded.tasks.length = 0;
		recorded.delays.length = 0;
		recorded.feedback.length = 0;
	});
}

async function read(page: Page): Promise<Recorded> {
	await page.waitForTimeout(150);
	return page.evaluate(() => structuredClone((window as unknown as RecorderWindow).__mainThread));
}

async function mainThreadMs(cdp: Session): Promise<number> {
	const { metrics } = await cdp.send('Performance.getMetrics');
	return (metrics.find((metric) => metric.name === 'TaskDuration')?.value ?? 0) * 1000;
}

async function selfTimes(cdp: Session): Promise<[string, number][]> {
	const { profile } = await cdp.send('Profiler.stop');
	const names = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
	const spent = new Map<string, number>();
	profile.samples?.forEach((id, index) => {
		const frame = names.get(id);
		if (!frame || frame.functionName === '(idle)') return;
		const file = frame.url.split('/').at(-1) || 'native';
		const label = `${frame.functionName || '(anonymous)'} ${file}:${frame.lineNumber}:${frame.columnNumber}`;
		spent.set(label, (spent.get(label) ?? 0) + (profile.timeDeltas?.[index] ?? 0) / 1000);
	});
	return [...spent].sort((a, b) => b[1] - a[1]).slice(0, 8);
}

/** Raw pointer events and one mutation observer: Playwright's own click and polling run in the page. */
async function clickAndComplete(page: Page, cdp: Session): Promise<number> {
	const box = await page.locator(RUN_BUTTON).boundingBox();
	if (!box) throw new Error('The run button is not on screen.');
	const completed = page.evaluate(
		(selector) =>
			new Promise<number>((resolve, reject) => {
				let clickedAt = 0;
				window.addEventListener('click', (event) => (clickedAt = event.timeStamp), { capture: true, once: true });
				const observer = new MutationObserver(() => {
					const failure = document.querySelector('#wasm-boundary .error-text');
					if (failure) return reject(new Error(`The comparison failed: ${failure.textContent}`));
					if (document.querySelectorAll(selector).length < 3) return;
					observer.disconnect();
					resolve(performance.now() - clickedAt);
				});
				observer.observe(document.querySelector('#wasm-boundary') as Element, { childList: true, subtree: true });
			}),
		RESULTS,
	);
	await page.waitForTimeout(100);
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2, button: 'left', clickCount: 1 } as const;
	await reset(page);
	await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point });
	await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point });
	return completed;
}

async function measureRun(browser: Browser) {
	const { page, cdp } = await openShowcase(browser);

	await reset(page);
	const stopIdle = typeWhile(cdp);
	await page.waitForTimeout(IDLE_WINDOW_MS);
	await stopIdle();
	const idle = await read(page);

	if (flags.has('profile')) {
		await cdp.send('Profiler.enable');
		await cdp.send('Profiler.start');
	}
	const stopBusy = typeWhile(cdp);
	const completionMs = await clickAndComplete(page, cdp).finally(stopBusy);
	const busy = await read(page);
	const profile = flags.has('profile') ? await selfTimes(cdp) : [];
	const matched = await page.locator('#wasm-boundary .verdict:not(.bad)').count();
	await page.context().close();
	return { idle, busy, completionMs, matched: matched === 1, profile };
}

async function measureLeaving(browser: Browser, running: boolean) {
	const { page, cdp } = await openShowcase(browser);
	if (running) {
		await page.evaluate((selector) => document.querySelector<HTMLButtonElement>(selector)?.click(), RUN_BUTTON);
		await page.waitForTimeout(LEAVE_AFTER_MS);
	}
	await page.evaluate(() => document.querySelector<HTMLAnchorElement>('main a[href="/showcases"]')?.click());
	await page.waitForFunction((selector) => !document.querySelector(selector), RUN_BUTTON);
	const before = await mainThreadMs(cdp);
	await page.waitForTimeout(AFTER_LEAVING_MS);
	const outlivedMs = (await mainThreadMs(cdp)) - before;
	const workers = page.workers().length;
	await page.context().close();
	return { outlivedMs, workers };
}

function quantile(values: number[], q: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
}

function summarizeInput(recorded: Recorded) {
	return {
		keys: recorded.feedback.length,
		longTasks: recorded.tasks.length,
		longestTaskMs: Math.max(0, ...recorded.tasks),
		blockedMs: recorded.tasks.reduce((sum, task) => sum + task - 50, 0),
		delayP50: quantile(recorded.delays, 0.5),
		delayP95: quantile(recorded.delays, 0.95),
		delayMax: Math.max(0, ...recorded.delays),
		feedbackP50: quantile(recorded.feedback, 0.5),
		feedbackP95: quantile(recorded.feedback, 0.95),
		feedbackMax: Math.max(0, ...recorded.feedback),
		withinFramePct:
			(100 * recorded.feedback.filter((ms) => ms <= FRAME_MS).length) / Math.max(1, recorded.feedback.length),
	};
}

const range = (values: number[]) =>
	`${quantile(values, 0.5).toFixed(1)} (${Math.min(...values).toFixed(1)}–${Math.max(...values).toFixed(1)})`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const measured: Awaited<ReturnType<typeof measureRun>>[] = [];
const left: Awaited<ReturnType<typeof measureLeaving>>[] = [];
const leftQuiet: Awaited<ReturnType<typeof measureLeaving>>[] = [];
try {
	for (let run = 0; run < runs; run += 1) {
		measured.push(await measureRun(browser));
		left.push(await measureLeaving(browser, true));
		leftQuiet.push(await measureLeaving(browser, false));
	}
} finally {
	await browser.close();
}

const idle = measured.map((run) => summarizeInput(run.idle));
const busy = measured.map((run) => summarizeInput(run.busy));
if (flags.has('json')) {
	console.log(JSON.stringify({ throttle, runs, idle, busy, measured, left, leftQuiet }, null, 1));
} else {
	console.log(`Boundary comparison, ${throttle}x CPU throttle, ${runs} runs: median (min–max)\n`);
	console.log('| Measure | Idle page | During a run |\n|---|---|---|');
	for (const key of Object.keys(busy[0]) as (keyof (typeof busy)[0])[]) {
		console.log(`| ${key} | ${range(idle.map((run) => run[key]))} | ${range(busy.map((run) => run[key]))} |`);
	}
	console.log(`\nCompletion: ${range(measured.map((run) => run.completionMs))} ms`);
	console.log(`Completed with matching results: ${measured.filter((run) => run.matched).length} of ${runs}`);
	console.log(
		`Main thread after leaving: ${range(left.map((run) => run.outlivedMs))} ms mid-run, ${range(leftQuiet.map((run) => run.outlivedMs))} ms with no run`,
	);
	console.log(`Workers alive after leaving mid-run: ${left.map((run) => run.workers).join(', ')}`);
	for (const [label, ms] of measured[0].profile) console.log(`${ms.toFixed(1)} ms  ${label}`);
}
