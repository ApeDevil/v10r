/**
 * First-load probe: what a first visit downloads, runs and waits for, for one or two builds of the
 * site. Method, numbers and the reading of them: scripts/perf/first-load/README.md
 *
 *   node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &   (in each build's directory)
 *   node --experimental-strip-types scripts/perf/first-load-probe.ts \
 *     --builds before=http://localhost:4181,after=http://localhost:4180 [--runs 5] [--paths /impressum,/] \
 *     [--priorities honours,ignores] [--preloads as-built,none,low]
 *
 * It refuses any origin but this machine.
 */
import { gzipSync } from 'node:zlib';
import { type Browser, chromium, type Page } from 'playwright';
import { type EdgePriorities, type Reply, selfSignedCertificate, slowLinkServer } from './first-load/slow-link.ts';
import { withoutModulePreloads } from './minimum-page/unhydrated-document.ts';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const STYLE_COOKIE = encodeURIComponent(JSON.stringify({ pid: 'P1', tid: 'T1', rid: 'R2', v: 1 }));
const PHONE = { width: 390, height: 844 };
const CPU_SLOWDOWN = 4;

const PRELOADS: Record<string, (html: string) => string> = {
	'as-built': (html) => html,
	none: withoutModulePreloads,
	low: (html) => html.replaceAll(' rel="modulepreload"', ' rel="modulepreload" fetchpriority="low"'),
};

/** Pressed every 50 ms from the first script on; the first press that shows `answer` is timed. */
const FIRST_USES = {
	menu: { press: 'menu', answer: '.sidebar-drawer' },
	shortcuts: { press: 'shortcuts', answer: '[role="dialog"] dl' },
} as const;
type FirstUse = keyof typeof FIRST_USES;

const argument = (name: string) => {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
};
const list = (name: string, fallback: string) => (argument(name) ?? fallback).split(',');
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const spread = (values: number[]) =>
	`${Math.round(median(values))} (${Math.round(Math.min(...values))}–${Math.round(Math.max(...values))})`;

function siteAt(origin: string) {
	const known = new Map<string, Reply>();
	return async (path: string): Promise<Reply> => {
		let reply = known.get(path);
		if (reply) return reply;
		const response = await fetch(origin + path, { headers: { 'user-agent': BROWSER_UA } });
		const body = Buffer.from(await response.arrayBuffer());
		const type = response.headers.get('content-type') ?? '';
		const compressed = /text|javascript|json|svg|xml/.test(type);
		reply = { status: response.status, type, body: compressed ? gzipSync(body) : body, compressed };
		known.set(path, reply);
		return reply;
	};
}

async function phone(browser: Browser, url: string) {
	const context = await browser.newContext({
		viewport: PHONE,
		userAgent: BROWSER_UA,
		ignoreHTTPSErrors: true,
		reducedMotion: 'reduce',
		serviceWorkers: 'block',
	});
	await context.addCookies([{ name: 'v10r_style', value: STYLE_COOKIE, url }]);
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
	return { context, page, cdp };
}

async function pressUntilAnswered(page: Page, use: FirstUse) {
	await page.addInitScript(({ press, answer }) => {
		const timer = setInterval(() => {
			if (press === 'menu') document.querySelector<HTMLButtonElement>('button.sidebar-fab')?.click();
			else window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true }));
			if (!document.querySelector(answer)) return;
			clearInterval(timer);
			Object.assign(window, { __answered: performance.now() });
		}, 50);
	}, FIRST_USES[use]);
}

async function visit(browser: Browser, url: string, path: string, use: FirstUse) {
	const { context, page, cdp } = await phone(browser, url);
	await pressUntilAnswered(page, use);
	await page.addInitScript(() => {
		new PerformanceObserver((entries) => {
			for (const entry of entries.getEntries()) Object.assign(window, { __largest: entry.startTime });
		}).observe({ type: 'largest-contentful-paint', buffered: true });
	});
	await page.goto(url + path, { waitUntil: 'load' });
	const answered = await page.waitForFunction(() => (window as unknown as { __answered?: number }).__answered);
	const sample = await page.evaluate(() => ({
		fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Number.NaN,
		lcp: (window as unknown as { __largest?: number }).__largest ?? Number.NaN,
	}));
	const { metrics } = await cdp.send('Performance.getMetrics');
	const task = (metrics.find((metric) => metric.name === 'TaskDuration')?.value ?? 0) * 1000;
	const answeredAt = (await answered.jsonValue()) ?? Number.NaN;
	await context.close();
	return { ...sample, answered: answeredAt, task };
}

/** Scripts named by the document are the startup; what follows them is what the page asked for by itself. */
async function downloads(browser: Browser, origin: string, path: string) {
	const site = siteAt(origin);
	const html = await (await fetch(origin + path, { headers: { 'user-agent': BROWSER_UA } })).text();
	const context = await browser.newContext({ viewport: PHONE, userAgent: BROWSER_UA, serviceWorkers: 'block' });
	await context.addCookies([{ name: 'v10r_style', value: STYLE_COOKIE, url: origin }]);
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const paths: string[] = [];
	page.on('response', (response) => paths.push(new URL(response.url()).pathname));
	await page.goto(origin + path, { waitUntil: 'load' });
	await page.waitForTimeout(5000);
	await context.close();
	const total = { startup: [0, 0], deferred: [0, 0], all: [0, 0] };
	for (const file of paths) {
		const bytes = (await site(file)).body.byteLength;
		const kinds: (keyof typeof total)[] = ['all'];
		if (file.endsWith('.js')) kinds.push(html.includes(file.slice(file.lastIndexOf('/') + 1)) ? 'startup' : 'deferred');
		for (const kind of kinds) {
			total[kind][0]++;
			total[kind][1] += bytes;
		}
	}
	return { total, errors };
}

async function main() {
	const builds = list('builds', 'build=http://localhost:4180').map((entry) => entry.split('=') as [string, string]);
	for (const [, origin] of builds)
		if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const paths = list('paths', '/impressum,/docs/foundation/principles,/,/showcases/shell/toasts');
	const priorities = list('priorities', 'honours,ignores') as EdgePriorities[];
	const preloads = list('preloads', 'as-built');
	const uses = list('uses', 'menu') as FirstUse[];
	const runs = Number(argument('runs') ?? 5);
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
		args: ['--ignore-certificate-errors'],
	});
	const kb = ([files, bytes]: number[]) => `${(bytes / 1024).toFixed(1)} (${files})`;
	console.log(
		'| Page | Build | Startup scripts KB (files) | Scripts after start | All requests |\n|---|---|--:|--:|--:|',
	);
	for (const path of paths)
		for (const [name, origin] of builds) {
			const { total, errors } = await downloads(browser, origin, path);
			console.log(`| ${path} | ${name} | ${kb(total.startup)} | ${kb(total.deferred)} | ${kb(total.all)} |`);
			for (const error of errors) {
				console.log(`PAGE ERROR ${path} ${name}: ${error}`);
				process.exitCode = 1;
			}
		}
	if (runs === 0) return browser.close();
	const certificate = selfSignedCertificate();
	console.log(
		'\n| Page | Edge and priorities | First use | Build | Preloads | FCP ms | LCP ms | Answered ms | Main thread ms |\n|---|---|---|---|---|--:|--:|--:|--:|',
	);
	for (const path of paths)
		for (const edge of priorities)
			for (const use of uses) {
				const variants = await Promise.all(
					builds.flatMap(([build, origin]) =>
						preloads.map(async (preload) => {
							const site = siteAt(origin);
							const html = await (await fetch(origin + path, { headers: { 'user-agent': BROWSER_UA } })).text();
							const document = gzipSync(PRELOADS[preload](html));
							const server = await slowLinkServer(
								async (asked) =>
									asked === path
										? { status: 200, type: 'text/html; charset=utf-8', body: document, compressed: true }
										: site(asked),
								edge,
								certificate,
							);
							return { build, preload, server, samples: [] as Awaited<ReturnType<typeof visit>>[] };
						}),
					),
				);
				for (let run = 0; run <= runs; run++)
					for (const variant of variants) {
						variant.server.reset();
						const sample = await visit(browser, variant.server.url, path, use);
						if (run > 0) variant.samples.push(sample);
					}
				for (const { build, preload, server, samples } of variants) {
					const cells = (['fcp', 'lcp', 'answered', 'task'] as const).map((name) =>
						spread(samples.map((sample) => sample[name])),
					);
					console.log(`| ${path} | ${edge} | ${use} | ${build} | ${preload} | ${cells.join(' | ')} |`);
					if (process.argv.includes('--urgencies')) {
						const counts: Record<string, number> = {};
						for (const [file, urgency] of server.urgencies) {
							const key = `${file.split('.').pop()} u=${urgency}`;
							counts[key] = (counts[key] ?? 0) + 1;
						}
						console.log(JSON.stringify(counts));
					}
					server.close();
				}
			}
	await browser.close();
}

await main();
