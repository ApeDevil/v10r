/**
 * Warm navigation probe: how long after a click, a key press, a tap or a history step does the
 * next page appear, once the reader has already been there? Every page of the journey is opened
 * once, then each is opened again by every kind of input. Time runs from the browser's timestamp
 * of the input to the first frame that holds the new page's heading.
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 --conditional &
 *   node --experimental-strip-types scripts/perf/warm-navigation-probe.ts --origin http://localhost:4180 \
 *     [--rtt 50] [--kbps 10000] [--cpu 4] [--laps 3] [--inputs click,back] [--json]
 *   … --sweep 5      # instead: rest on five links never opened before, then click the last one
 *                  [--dwell 100]
 *
 * It refuses any origin but this machine.
 */
import { type BrowserContext, type CDPSession, chromium, type Page } from 'playwright';

const JOURNEY = [
	'/',
	'/showcases',
	'/docs/pattern-library',
	'/cost-efficiency',
	'/docs/foundation/principles',
	'/workflows',
];
const TARGET_MS = 50;
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const INPUTS = {
	hover: 'pointer rests on the link for 300 ms, then clicks',
	click: 'pointer arrives and clicks at once, 80 ms press',
	keyboard: 'Tab focus for 300 ms, then Enter',
	tap: 'touch, 80 ms press',
	back: 'history back',
	forward: 'history forward',
} as const;
type Input = keyof typeof INPUTS;

interface Sample {
	input: Input;
	to: string;
	shown: number;
	dataRequests: number;
	dataWait: number;
}

interface Clock {
	started: number;
	shown: number;
	arm(path: string): void;
	step(delta: number): void;
}

const CLOCK = () => {
	const clock: Clock = {
		started: 0,
		shown: 0,
		arm(path) {
			clock.started = 0;
			clock.shown = 0;
			const heading = () => document.querySelector('#main-content h1');
			const [before, text] = [heading(), heading()?.textContent];
			const observer = new MutationObserver(() => {
				const now = heading();
				if (location.pathname !== path || !now || (now === before && now.textContent === text)) return;
				observer.disconnect();
				requestAnimationFrame(() => {
					const channel = new MessageChannel();
					channel.port1.onmessage = () => {
						clock.shown = performance.now();
					};
					channel.port2.postMessage(null);
				});
			});
			observer.observe(document.body, { childList: true, subtree: true, characterData: true });
		},
		step(delta) {
			clock.started = performance.now();
			history.go(delta);
		},
	};
	addEventListener(
		'click',
		(event) => {
			clock.started = event.timeStamp;
		},
		true,
	);
	(window as unknown as { __clock: Clock }).__clock = clock;
};

function argument(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`);
	return index >= 0 ? process.argv[index + 1] : undefined;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Conditions {
	rtt: number;
	kbps: number;
	cpu: number;
}

async function throttle(cdp: CDPSession, { rtt, kbps, cpu }: Conditions) {
	await cdp.send('Network.enable');
	if (rtt || kbps) {
		const throughput = kbps ? (kbps * 1000) / 8 : -1;
		await cdp.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: rtt,
			downloadThroughput: throughput,
			uploadThroughput: throughput,
		});
	}
	if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
}

async function placeLinks(page: Page) {
	await page.evaluate((paths) => {
		const nav = document.createElement('nav');
		nav.id = 'warm-links';
		nav.style.cssText = 'position:fixed;top:0;right:0;z-index:2147483647;background:#fff';
		for (const path of paths) {
			const link = document.createElement('a');
			link.href = path;
			link.textContent = path;
			link.style.cssText = 'display:block;height:24px;width:240px;outline-offset:-2px';
			nav.append(link);
		}
		document.body.append(nav);
	}, JOURNEY);
}

async function act(page: Page, cdp: CDPSession, input: Input, path: string) {
	const x = (page.viewportSize()?.width ?? 1280) - 120;
	const y = JOURNEY.indexOf(path) * 24 + 12;
	const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', button: 'left' | 'none') =>
		cdp.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: button === 'left' ? 1 : 0 });
	if (input === 'back' || input === 'forward') {
		const delta = input === 'back' ? -1 : 1;
		await page.evaluate((by) => (window as unknown as { __clock: Clock }).__clock.step(by), delta);
	} else if (input === 'keyboard') {
		await page.evaluate((to) => {
			document.querySelector<HTMLElement>(`#warm-links a[href="${to}"]`)?.focus();
		}, path);
		await pause(300);
		const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
		await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter });
		await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
	} else if (input === 'tap') {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		await pause(80);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	} else {
		await mouse('mouseMoved', 'none');
		if (input === 'hover') await pause(300);
		await mouse('mousePressed', 'left');
		await pause(80);
		await mouse('mouseReleased', 'left');
	}
}

async function visit(page: Page, cdp: CDPSession, input: Input, path: string): Promise<Sample> {
	await page.evaluate((to) => {
		performance.clearResourceTimings();
		(window as unknown as { __clock: Clock }).__clock.arm(to);
	}, path);
	await act(page, cdp, input, path);
	const deadline = Date.now() + 20_000;
	let read = { started: 0, shown: 0, dataEnd: 0, dataRequests: 0 };
	while (read.shown === 0) {
		if (Date.now() > deadline) throw new Error(`${input} to ${path} never showed the page`);
		await pause(40);
		read = await page.evaluate(() => {
			const { started, shown } = (window as unknown as { __clock: Clock }).__clock;
			const data = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((entry) =>
				entry.name.includes('__data.json'),
			);
			return {
				started,
				shown,
				dataEnd: Math.max(0, ...data.map((entry) => entry.responseEnd)),
				dataRequests: data.filter((entry) => entry.transferSize > 0).length,
			};
		});
	}
	await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 700, button: 'none' });
	await pause(150);
	return {
		input,
		to: path,
		shown: read.shown - read.started,
		dataRequests: read.dataRequests,
		dataWait: Math.max(0, read.dataEnd - read.started),
	};
}

/** What passing over links costs a slow connection: bytes nobody asked for, and the click that waits behind them. */
async function sweep(
	open: () => Promise<BrowserContext>,
	origin: string,
	resting: number,
	dwell: number,
	network: Conditions,
) {
	const context = await open();
	const page = await context.newPage();
	await page.goto(origin + JOURNEY[0], { waitUntil: 'networkidle' });
	await placeLinks(page);
	const cdp = await context.newCDPSession(page);
	await throttle(cdp, network);
	const passed = JOURNEY.slice(1, 1 + resting);
	const target = passed[passed.length - 1];
	await page.evaluate((to) => {
		performance.clearResourceTimings();
		(window as unknown as { __clock: Clock }).__clock.arm(to);
	}, target);
	const x = 1160;
	for (const path of passed) {
		await cdp.send('Input.dispatchMouseEvent', {
			type: 'mouseMoved',
			x,
			y: JOURNEY.indexOf(path) * 24 + 12,
			button: 'none',
		});
		await pause(dwell);
	}
	await act(page, cdp, 'click', target);
	await page.waitForFunction(() => (window as unknown as { __clock: Clock }).__clock.shown > 0, null, {
		polling: 100,
		timeout: 60_000,
	});
	await page.waitForLoadState('networkidle');
	const read = await page.evaluate((to) => {
		const { started, shown } = (window as unknown as { __clock: Clock }).__clock;
		const loaded = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
		const bytes = loaded.reduce((sum, entry) => sum + entry.encodedBodySize, 0);
		const guesses = loaded.filter(
			({ name }) => name.includes('__data.json') && !new URL(name).pathname.startsWith(`${to}/__data`),
		);
		return { shown: Math.round(shown - started), requests: loaded.length, bytes, unusedData: guesses.length };
	}, target);
	await context.close();
	return read;
}

const quantile = (values: number[], share: number) =>
	[...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))];

export function summarize(samples: Sample[]) {
	return [...new Set(samples.map(({ input }) => input))].map((input) => {
		const own = samples.filter((sample) => sample.input === input);
		const shown = own.map((sample) => sample.shown);
		return {
			input,
			n: own.length,
			median: Math.round(quantile(shown, 0.5)),
			p95: Math.round(quantile(shown, 0.95)),
			within: own.filter((sample) => sample.shown <= TARGET_MS).length,
			dataWait: Math.round(
				quantile(
					own.map((sample) => sample.dataWait),
					0.5,
				),
			),
			dataRequests: own.reduce((sum, sample) => sum + sample.dataRequests, 0),
		};
	});
}

async function run() {
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw new Error('this machine only');
	const rtt = Number(argument('rtt') ?? 0);
	const kbps = Number(argument('kbps') ?? 0);
	const cpu = Number(argument('cpu') ?? 1);
	const laps = Number(argument('laps') ?? 3);
	const inputs = (argument('inputs')?.split(',') ?? Object.keys(INPUTS)) as Input[];

	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium',
	});
	const open = async () => {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			userAgent: BROWSER_UA,
			hasTouch: true,
		});
		await context.addInitScript(CLOCK);
		return context;
	};
	const resting = Number(argument('sweep') ?? 0);
	const dwell = Number(argument('dwell') ?? 100);
	if (resting) {
		const rows = [];
		for (let lap = 0; lap < laps; lap++) rows.push(await sweep(open, origin, resting, dwell, { rtt, kbps, cpu }));
		await browser.close();
		console.log(`rtt ${rtt} ms, ${kbps || 'unlimited'} kbps, cpu ${cpu}x; ${resting} links rested on for ${dwell} ms`);
		console.table(rows);
		return;
	}
	const context = await open();
	const page = await context.newPage();
	await page.goto(origin + JOURNEY[0], { waitUntil: 'networkidle' });
	const reject = page.getByRole('button', { name: 'Reject all' });
	if (await reject.isVisible()) await reject.click();
	await placeLinks(page);
	const cdp = await context.newCDPSession(page);
	for (const path of [...JOURNEY.slice(1), JOURNEY[0]]) await visit(page, cdp, 'click', path);
	await throttle(cdp, { rtt, kbps, cpu });

	const samples: Sample[] = [];
	const [first, ...others] = JOURNEY;
	const record = (sample: Sample) => {
		if (inputs.includes(sample.input)) samples.push(sample);
	};
	const pressed = inputs.filter((input) => input !== 'back' && input !== 'forward');
	const history = pressed.length < inputs.length;
	for (let lap = 0; lap < laps; lap++)
		for (const input of pressed.length > 0 ? pressed : (['click'] as const)) {
			for (const path of [...others, first]) record(await visit(page, cdp, input, path));
			if (!history || (input === 'tap' && pressed.length > 1)) continue;
			for (const path of [...others].reverse()) record(await visit(page, cdp, 'back', path));
			for (const path of [...others.slice(1), first]) record(await visit(page, cdp, 'forward', path));
		}
	await browser.close();

	const conditions = { rtt, kbps, cpu, laps, journey: JOURNEY };
	if (process.argv.includes('--json')) console.log(JSON.stringify({ conditions, samples }, null, '\t'));
	else {
		console.log(`rtt ${rtt} ms, ${kbps || 'unlimited'} kbps, cpu ${cpu}x, ${laps} laps; target ${TARGET_MS} ms`);
		console.table(summarize(samples));
	}
}

if (import.meta.main) await run();
