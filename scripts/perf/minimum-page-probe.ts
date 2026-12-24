/**
 * Minimum viable page probe: what representative public pages load, next to documents derived from
 * the same build that show the same thing with less. Method, numbers and the reading of them:
 * docs/blueprint/velocity/minimum-page.md
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/minimum-page-probe.ts --origin http://localhost:4180 \
 *     [--paths /impressum,/showcases/shell/toasts] [--runs 5] [--write <directory>] [--json]
 *
 * `--runs 0` skips the timed loads. Exits 1 when a derived page differs from the live one.
 * It refuses any origin but this machine.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createSecureServer } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';
import { build } from 'vite';
import {
	hydrationParts,
	withInlineStyles,
	withoutHydration,
	withoutModulePreloads,
} from './minimum-page/unhydrated-document.ts';
import {
	type ElementState,
	matchingSelectors,
	parseStyles,
	restingSelector,
	selectorsOf,
	usedStyles,
} from './minimum-page/used-styles.ts';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const STYLE_COOKIE = encodeURIComponent(JSON.stringify({ pid: 'P1', tid: 'T1', rid: 'R2', v: 1 }));
const TOAST_PAGE = '/showcases/shell/toasts';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const SETTLE_MS = 2500;
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 };
const CPU_SLOWDOWN = 4;

const VARIANTS = [
	'live',
	'live-unpreloaded',
	'unhydrated',
	'inline-used',
	'content-only',
	'plain-script',
	'svelte-island',
] as const;
type Variant = (typeof VARIANTS)[number];

interface Reply {
	status: number;
	type: string;
	body: Buffer;
	encoded: Buffer | null;
}

interface Loaded {
	path: string;
	kind: string;
	decoded: number;
	wire: number;
}

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

const median = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)];
};
const gz = (text: string | Buffer) => gzipSync(text).byteLength;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

const reply = (type: string, body: Buffer, status = 200): Reply => ({
	status,
	type,
	body,
	encoded: /text|javascript|json|svg|xml/.test(type) ? gzipSync(body) : null,
});

function selfSignedCertificate() {
	const directory = mkdtempSync(join(tmpdir(), 'minimum-page-'));
	const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')];
	const subject = ['-subj', '/CN=localhost', '-days', '1'];
	execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', ...subject, '-keyout', key, '-out', cert], {
		stdio: 'ignore',
	});
	return { key: readFileSync(key), cert: readFileSync(cert) };
}

/**
 * One origin per variant: its derived documents first, everything else from the served build.
 * Timed loads need HTTP/2, as the platform answers; bytes are counted over plain HTTP, because a
 * browser caches nothing from an origin with an untrusted certificate.
 */
async function frontServer(
	origin: string,
	documents: ReadonlyMap<string, Reply>,
	cache: Map<string, Reply>,
	certificate?: ReturnType<typeof selfSignedCertificate>,
) {
	const requested: string[] = [];
	const respond = async (path: string): Promise<[number, Record<string, string>, Buffer]> => {
		requested.push(path);
		let found = documents.get(path) ?? cache.get(path);
		if (!found) {
			const answer = await fetch(origin + path, { headers: { 'user-agent': BROWSER_UA } });
			found = reply(answer.headers.get('content-type') ?? '', Buffer.from(await answer.arrayBuffer()), answer.status);
			cache.set(path, found);
		}
		const headers = {
			'content-type': found.type,
			...(found.encoded ? { 'content-encoding': 'gzip' } : {}),
			'cache-control': path.includes('/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache',
		};
		return [found.status, headers, found.encoded ?? found.body];
	};
	const listener = async (request: IncomingMessage, response: ServerResponse) => {
		const [status, headers, body] = await respond(request.url ?? '/');
		response.writeHead(status, headers).end(body);
	};
	const server = certificate ? createSecureServer({ ...certificate, allowHTTP1: true }) : createServer(listener);
	if (certificate) server.on('request', listener);
	await new Promise<void>((ready) => server.listen(0, () => ready()));
	return {
		url: `${certificate ? 'https' : 'http'}://localhost:${(server.address() as AddressInfo).port}`,
		requested,
		close: () => server.close(),
	};
}

interface ContextShape {
	viewport?: typeof DESKTOP;
	dark?: boolean;
	consent?: boolean;
}

async function readerContext(browser: Browser, url: string, shape: ContextShape = {}): Promise<BrowserContext> {
	const context = await browser.newContext({
		viewport: shape.viewport ?? DESKTOP,
		userAgent: BROWSER_UA,
		ignoreHTTPSErrors: true,
		reducedMotion: 'reduce',
		colorScheme: shape.dark ? 'dark' : 'light',
	});
	const cookies = [{ name: 'v10r_style', value: STYLE_COOKIE, url }];
	if (shape.consent) cookies.push({ name: 'v10r_consent', value: 'necessary', url });
	await context.addCookies(cookies);
	return context;
}

const KINDS: Record<string, string> = {
	document: 'html',
	script: 'js',
	stylesheet: 'css',
	font: 'font',
	image: 'image',
	fetch: 'data',
	xhr: 'data',
};

/** The cold load to rest: every response the page asked for, and how much of each script had run. */
async function coldLoad(browser: Browser, url: string, path: string, cache: Map<string, Reply>) {
	const context = await readerContext(browser, url);
	const page = await context.newPage();
	const loaded: Loaded[] = [];
	page.on('response', (response) => {
		const address = new URL(response.url());
		if (address.origin !== url) return;
		const size = cache.get(address.pathname + address.search);
		const kind = KINDS[response.request().resourceType()] ?? 'other';
		const decoded = size?.body.byteLength ?? 0;
		loaded.push({ path: address.pathname, kind, decoded, wire: size ? (size.encoded ?? size.body).byteLength : 0 });
	});
	await page.coverage.startJSCoverage({ resetOnNavigation: false });
	await page.goto(url + path, { waitUntil: 'load' });
	await page.waitForTimeout(SETTLE_MS);
	const executed = new Map<string, number>();
	for (const entry of await page.coverage.stopJSCoverage()) {
		const length = entry.source?.length ?? 0;
		const ran = new Uint8Array(length).fill(1);
		const ranges = entry.functions.flatMap((fn) => fn.ranges);
		ranges.sort((a, b) => b.endOffset - b.startOffset - (a.endOffset - a.startOffset));
		for (const range of ranges) ran.fill(range.count > 0 ? 1 : 0, range.startOffset, range.endOffset);
		executed.set(new URL(entry.url).pathname, length ? sum([...ran]) / length : 0);
	}
	await context.close();
	return { loaded, executed };
}

const readable = (page: Page) =>
	page.evaluate(() => ({
		text: (document.body.textContent ?? '').replace(/\s+/g, ' ').trim(),
		links: [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')),
	}));

/** One screen at rest; `asServed` keeps the client's script files from loading. */
async function picture(browser: Browser, url: string, path: string, shape: ContextShape, asServed: boolean) {
	const context = await readerContext(browser, url, { ...shape, consent: true });
	const page = await context.newPage();
	if (asServed) await page.route('**/*.js', (route) => route.abort());
	await page.goto(url + path, { waitUntil: 'load' });
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(asServed ? 200 : 1500);
	const image = await page.screenshot({ animations: 'disabled', caret: 'hide' });
	await context.close();
	return image;
}

/** Share of pixels that differ at all, decoded by the browser itself. */
async function differingPixels(page: Page, first: Buffer, second: Buffer): Promise<number> {
	if (first.equals(second)) return 0;
	return page.evaluate(
		async (sources) => {
			const [a, b] = await Promise.all(
				sources.map(async (source) => {
					const image = new Image();
					image.src = `data:image/png;base64,${source}`;
					await image.decode();
					const canvas = new OffscreenCanvas(image.width, image.height);
					const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
					context.drawImage(image, 0, 0);
					return context.getImageData(0, 0, image.width, image.height).data;
				}),
			);
			if (a.length !== b.length) return 1;
			let different = 0;
			for (let at = 0; at < a.length; at += 4)
				if (a[at] !== b[at] || a[at + 1] !== b[at + 1] || a[at + 2] !== b[at + 2]) different++;
			return different / (a.length / 4);
		},
		[first.toString('base64'), second.toString('base64')],
	);
}

/** What the toast page does for its reader, as a transcript two implementations can be compared by. */
async function toastTranscript(browser: Browser, url: string) {
	const context = await readerContext(browser, url, { consent: true });
	const page = await context.newPage();
	page.setDefaultTimeout(5000);
	const region = page.getByRole('region', { name: 'Notifications' });
	const button = (name: string) => page.locator('.demo-section').getByRole('button', { name, exact: true });
	const steps: Record<string, unknown> = {};
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const read = async (step: string) => {
		await page.waitForTimeout(400);
		steps[step] = await page.evaluate(() => ({
			region: [...document.querySelectorAll('.toast-region > *')].map((toast) => [
				toast.querySelector('.toast-message')?.textContent?.trim(),
				toast.className.match(/toast-(success|error|warning|info)/)?.[1],
				toast.getAttribute('aria-atomic'),
				toast.querySelector('button')?.getAttribute('aria-label'),
			]),
			list: [...document.querySelectorAll('.toast-list > li')].map((item) =>
				item.textContent?.replace(/\s+/g, ' ').trim(),
			),
			heading: document.querySelector('.toast-preview h3')?.textContent ?? null,
		}));
	};
	await page.goto(url + TOAST_PAGE, { waitUntil: 'load' });
	await page.waitForTimeout(1500);
	await read('at rest');
	if (errors.length > 0) throw new Error(`${url}: ${errors.join('; ')}`);
	for (const kind of ['Success', 'Error', 'Warning']) await button(kind).click();
	await read('three kinds');
	await region.getByRole('button').first().click();
	await read('first dismissed in the region');
	await page.locator('.toast-list button').first().click();
	await read('second dismissed in the list');
	await region.locator('.toast-warning').hover();
	await page.waitForTimeout(5500);
	await read('held under the pointer');
	await page.mouse.move(5, 5);
	await page.waitForTimeout(5400);
	await read('gone after five seconds');
	await button('Show Multiple Toasts (max 5)').click();
	await page.waitForTimeout(1300);
	await button('Info').click();
	await read('six raised, five shown');
	const picture = await page.screenshot({ animations: 'disabled', caret: 'hide' });
	await region.getByRole('button').first().click();
	await read('the sixth moves up');
	await context.close();
	return { steps, picture };
}

async function toastStates(browser: Browser, url: string): Promise<ElementState[]> {
	const context = await readerContext(browser, url, { consent: true });
	const page = await context.newPage();
	await page.goto(url + TOAST_PAGE, { waitUntil: 'load' });
	await page.waitForTimeout(1500);
	for (const kind of ['Success', 'Error', 'Warning', 'Info'])
		await page.locator('.demo-section').getByRole('button', { name: kind, exact: true }).click();
	await page.waitForTimeout(600);
	const states = await page.evaluate(() =>
		['.toast-region', '.demo-section'].map((selector) => ({
			selector,
			html: (document.querySelector(selector)?.outerHTML ?? '').replace(/<!--.*?-->/g, ''),
		})),
	);
	await context.close();
	return states;
}

/** The styles one open document uses, read from the stylesheet files it links. */
async function stylesInUse(page: Page, cache: Map<string, Reply>, states: ElementState[] = []): Promise<string> {
	const { sheets, fonts } = await page.evaluate(async () => {
		await document.fonts.ready;
		const paths = (entries: { name: string }[]) => entries.map((entry) => new URL(entry.name).pathname);
		const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
		return {
			sheets: paths(links.map((link) => ({ name: link.href }))),
			fonts: paths(performance.getEntriesByType('resource').filter((entry) => /\.woff2$/.test(entry.name))),
		};
	});
	const css = sheets.map((path) => {
		const text = cache.get(path)?.body.toString('utf-8');
		if (text === undefined) throw new Error(`The stylesheet ${path} was not served.`);
		return text.replace(/url\((["']?)(\.{1,2}\/[^"')]+)\1\)/g, (_, __, file: string) => {
			return `url(${new URL(file, `http://localhost${path}`).pathname})`;
		});
	});
	const rules = parseStyles(css.join('\n'));
	const selectors = selectorsOf(rules);
	const hits = await page.evaluate(matchingSelectors, { probes: selectors.map(restingSelector), states });
	const markup = await page.evaluate(() => document.body.outerHTML);
	return usedStyles(rules, { matched: new Set(hits.map((at) => selectors[at])), fonts, markup });
}

async function bundled(entry: string): Promise<string> {
	const output = await build({
		configFile: false,
		logLevel: 'error',
		plugins: [svelte({ configFile: false, compilerOptions: { css: 'external' } })],
		build: {
			write: false,
			rollupOptions: {
				input: resolve('scripts/perf/minimum-page', entry),
				treeshake: {
					moduleSideEffects: [
						{ test: /\/src\/lib\/components\/[^?]*\.(svelte|ts|js)$/, external: false, sideEffects: false },
						{ test: /\/src\/lib\/paraglide\/messages(\.js$|\/)/, external: false, sideEffects: false },
					],
				},
			},
		},
	});
	const files = [output].flat().flatMap((result) => ('output' in result ? result.output : []));
	return files
		.filter((file) => file.type === 'chunk')
		.map((chunk) => chunk.code)
		.join('\n');
}

/** Loaded as a file: the page's own content security policy refuses an inline script it does not know. */
const withScript = (html: string, file: string, templates = '') =>
	html.replace('</body>', () => `${templates}<script type="module" src="${file}"></script></body>`);

const toastTemplates = (states: ElementState[]) =>
	`<template id="toast-templates">${states[0].html}${states[1].html.slice(states[1].html.indexOf('<div class="toast-preview'), states[1].html.lastIndexOf('</section>'))}</template>`;

/** Which part of the client a script belongs to: the first of these closures that holds it. */
function scriptLayers(html: string): Map<string, string> {
	const manifest = JSON.parse(readFileSync('.svelte-kit/output/client/.vite/manifest.json', 'utf-8')) as Record<
		string,
		{ file: string; imports?: string[]; dynamicImports?: string[] }
	>;
	const owner = new Map<string, string>();
	const claim = (root: string, layer: string) => {
		const queue = [root];
		for (let key = queue.pop(); key; key = queue.pop()) {
			const chunk = manifest[key];
			if (!chunk || owner.has(`/${chunk.file}`)) continue;
			owner.set(`/${chunk.file}`, layer);
			queue.push(...(chunk.imports ?? []));
		}
	};
	const generated = '.svelte-kit/generated/build/client-optimized';
	const entry = Object.keys(manifest).find((key) => key.endsWith('runtime/client/entry.js')) ?? '';
	for (const root of [entry, ...(manifest[entry]?.dynamicImports ?? [])]) claim(root, 'framework runtime');
	claim(`${generated}/app.js`, 'route table');
	const nodes =
		html
			.match(/node_ids: \[([^\]]*)\]/)?.[1]
			.split(',')
			.map((id) => id.trim()) ?? [];
	const names = ['root layout', 'locale layout', 'site shell'];
	nodes.forEach((node, at) => {
		const layer = at === nodes.length - 1 ? 'the page' : (names[at] ?? 'section layouts');
		claim(`${generated}/nodes/${node}.js`, layer);
	});
	return owner;
}

async function slowPhone(browser: Browser, url: string) {
	const context = await readerContext(browser, url, { viewport: PHONE });
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Performance.enable');
	await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
	return { context, page, cdp };
}

/** When the toast page first answers a press, for a reader who keeps pressing: hydration's own clock. */
async function firstAnswer(browser: Browser, url: string): Promise<number> {
	const { context, page } = await slowPhone(browser, url);
	await context.addInitScript(() => {
		const press = setInterval(() => {
			document.querySelector<HTMLButtonElement>('.demo-section button')?.click();
			if (!document.querySelector('.toast-region > *')) return;
			clearInterval(press);
			Object.assign(window, { __answered: performance.now() });
		}, 50);
	});
	await page.goto(url + TOAST_PAGE, { waitUntil: 'commit' });
	const answered = await page.waitForFunction(() => (window as unknown as { __answered?: number }).__answered);
	const at = await answered.jsonValue();
	await context.close();
	return at ?? Number.NaN;
}

async function timedLoad(browser: Browser, url: string, path: string) {
	const { context, page, cdp } = await slowPhone(browser, url);
	await context.addInitScript(() => {
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) Object.assign(window, { __largest: entry.startTime });
		}).observe({ type: 'largest-contentful-paint', buffered: true });
	});
	await page.goto(url + path, { waitUntil: 'load' });
	await page.waitForTimeout(1000);
	const paints = await page.evaluate(() => ({
		fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Number.NaN,
		lcp: (window as unknown as { __largest?: number }).__largest ?? Number.NaN,
		load: performance.getEntriesByType('navigation')[0].toJSON().loadEventEnd as number,
	}));
	const { metrics } = await cdp.send('Performance.getMetrics');
	const task = (metrics.find((metric) => metric.name === 'TaskDuration')?.value ?? 0) * 1000;
	await context.close();
	return { ...paints, task };
}

function tally(loaded: Loaded[]) {
	const byKind: Record<string, { requests: number; decoded: number; wire: number }> = {};
	for (const file of loaded) {
		byKind[file.kind] ??= { requests: 0, decoded: 0, wire: 0 };
		const line = byKind[file.kind];
		line.requests++;
		line.decoded += file.decoded;
		line.wire += file.wire;
	}
	return { byKind, requests: loaded.length, wire: sum(loaded.map((file) => file.wire)) };
}

async function probePage(browser: Browser, origin: string, path: string, runs: number, cache: Map<string, Reply>) {
	const servers = new Map<Variant, Awaited<ReturnType<typeof frontServer>>>();
	const open = async (variant: Variant, html?: string) => {
		const documents = new Map<string, Reply>();
		if (html !== undefined) documents.set(path, reply('text/html; charset=utf-8', Buffer.from(html)));
		const server = await frontServer(origin, documents, cache);
		servers.set(variant, server);
		return server.url;
	};
	const documents = new Map<Variant, string>();
	const live = await open('live');
	const liveHtml = await (await fetch(origin + path, { headers: { 'user-agent': BROWSER_UA } })).text();
	documents.set('live', liveHtml);
	documents.set('live-unpreloaded', withoutModulePreloads(liveHtml));
	documents.set('unhydrated', withoutHydration(liveHtml));
	const unhydrated = await open('unhydrated', documents.get('unhydrated'));

	const states = path === TOAST_PAGE ? await toastStates(browser, live) : [];
	const context = await readerContext(browser, unhydrated);
	const page = await context.newPage();
	page.setDefaultTimeout(8000);
	await page.goto(unhydrated + path, { waitUntil: 'load' });
	const restingCss = await stylesInUse(page, cache);
	documents.set('inline-used', withInlineStyles(documents.get('unhydrated') ?? '', restingCss));
	const content = await page.evaluate(() => {
		const main = document.querySelector('main');
		if (!main?.firstElementChild) throw new Error('No main content');
		main.replaceChildren(main.firstElementChild);
		document.body.replaceChildren(main);
		return document.body.outerHTML;
	});
	const contentCss = await stylesInUse(page, cache);
	documents.set(
		'content-only',
		withInlineStyles(
			(documents.get('unhydrated') ?? '').replace(/<body[\s\S]*<\/body>/, () => content),
			contentCss,
		),
	);
	if (states.length > 0) {
		await page.goto(unhydrated + path, { waitUntil: 'load' });
		const css = await stylesInUse(page, cache, states);
		const [plain, island] = await Promise.all([bundled('toast-page.js'), bundled('toast-island.ts')]);
		cache.set('/minimum-page/plain-script.js', reply('text/javascript', Buffer.from(plain)));
		cache.set('/minimum-page/svelte-island.js', reply('text/javascript', Buffer.from(island)));
		const styled = withInlineStyles(documents.get('unhydrated') ?? '', css);
		documents.set('plain-script', withScript(styled, '/minimum-page/plain-script.js', toastTemplates(states)));
		documents.set('svelte-island', withScript(styled, '/minimum-page/svelte-island.js'));
	}
	await context.close();
	const directory = argument('write');
	if (directory) {
		mkdirSync(directory, { recursive: true });
		for (const [variant, html] of documents)
			writeFileSync(join(directory, `${path.replace(/\//g, '_')}.${variant}.html`), html);
	}
	for (const [variant, html] of documents) if (!servers.has(variant)) await open(variant, html);
	const urlOf = (variant: Variant) => servers.get(variant)?.url ?? '';

	const failures: string[] = [];
	const scratch = await (await browser.newContext()).newPage();
	const changedByHydration: Record<string, number> = {};
	const reading = new Map<Variant, string>();
	for (const variant of documents.keys()) {
		const reader = await readerContext(browser, urlOf(variant));
		const tab = await reader.newPage();
		await tab.route('**/*.js', (route) => route.abort());
		await tab.goto(urlOf(variant) + path, { waitUntil: 'load' });
		await tab.evaluate(() => {
			for (const element of document.querySelectorAll('script, template, style')) element.remove();
		});
		reading.set(variant, JSON.stringify(await readable(tab)));
		await reader.close();
		if (variant !== 'content-only' && reading.get(variant) !== reading.get('live'))
			failures.push(`${path} ${variant}: text or links differ from the live document`);
	}
	const shapes = [DESKTOP, PHONE].flatMap((viewport) => [false, true].map((dark) => ({ viewport, dark })));
	await Promise.all(
		shapes.map(async (shape) => {
			const label = `${shape.viewport.width}${shape.dark ? ' dark' : ' light'}`;
			const served = await picture(browser, live, path, shape, true);
			changedByHydration[label] = await differingPixels(
				scratch,
				served,
				await picture(browser, live, path, shape, false),
			);
			for (const variant of documents.keys()) {
				if (variant === 'live' || variant === 'content-only') continue;
				const share = await differingPixels(scratch, served, await picture(browser, urlOf(variant), path, shape, true));
				if (share > 0) failures.push(`${path} ${variant} ${label}: ${(share * 100).toFixed(3)} % of pixels differ`);
			}
		}),
	);
	if (states.length > 0) {
		const [expected, ...others] = await Promise.all(
			(['live', 'plain-script', 'svelte-island'] as const).map((variant) => toastTranscript(browser, urlOf(variant))),
		);
		for (const [at, variant] of (['plain-script', 'svelte-island'] as const).entries()) {
			for (const [step, state] of Object.entries(expected.steps))
				if (JSON.stringify(others[at].steps[step]) !== JSON.stringify(state))
					failures.push(
						`${path} ${variant}: "${step}" differs: ${JSON.stringify(others[at].steps[step])} instead of ${JSON.stringify(state)}`,
					);
			const share = await differingPixels(scratch, expected.picture, others[at].picture);
			if (share > 0) failures.push(`${path} ${variant} with toasts: ${(share * 100).toFixed(3)} % of pixels differ`);
		}
	}
	await scratch.context().close();

	const loads: Record<string, ReturnType<typeof tally>> = {};
	const layers: Record<string, { files: number; wire: number; ranOf: number }> = {};
	let liveStyles = 0;
	let worker: { requests: number; wire: number } | null = null;
	for (const variant of documents.keys()) {
		const server = servers.get(variant);
		if (!server) continue;
		server.requested.length = 0;
		cache.set(path, reply('text/html; charset=utf-8', Buffer.from(documents.get(variant) ?? '')));
		const { loaded, executed } = await coldLoad(browser, server.url, path, cache);
		loads[variant] = tally(loaded);
		cache.delete(path);
		if (variant !== 'live') continue;
		liveStyles = sum(loaded.filter((file) => file.kind === 'css').map((file) => file.wire));
		const byPage = [...loaded.map((file) => file.path)];
		const extra = server.requested.filter((requested) => {
			const at = byPage.indexOf(new URL(requested, live).pathname);
			if (at !== -1) byPage.splice(at, 1);
			return at === -1;
		});
		worker = {
			requests: extra.length,
			wire: sum(
				extra.map((requested) => (cache.get(requested)?.encoded ?? cache.get(requested)?.body)?.byteLength ?? 0),
			),
		};
		const owners = scriptLayers(liveHtml);
		for (const file of loaded.filter((entry) => entry.kind === 'js')) {
			const layer = owners.get(file.path) ?? 'after start';
			layers[layer] ??= { files: 0, wire: 0, ranOf: 0 };
			layers[layer].files++;
			layers[layer].wire += file.wire;
			layers[layer].ranOf += file.wire * (executed.get(file.path) ?? 0);
		}
	}
	const parts = hydrationParts(liveHtml);
	const unstyled = withInlineStyles(documents.get('unhydrated') ?? '', '');
	const composition = {
		liveDocument: gz(liveHtml),
		withoutStartScript: gz(liveHtml.replace(parts.startScript, '')),
		withoutHydration: gz(documents.get('unhydrated') ?? ''),
		pageDataDecoded: parts.pageData.length,
		contentOnlyMarkup: gz(withInlineStyles(documents.get('content-only') ?? '', '')),
		unstyledMarkup: gz(unstyled),
		liveStyles,
		usedStyles: gz(restingCss),
		contentStyles: gz(contentCss),
	};
	const answers: Record<string, { median: number; min: number; max: number }> = {};
	const timings: Record<string, Record<string, { median: number; min: number; max: number }>> = {};
	const timedVariants = [...documents.keys()].filter((variant) => variant !== 'content-only');
	const samples = new Map<Variant, Awaited<ReturnType<typeof timedLoad>>[]>();
	if (runs > 0) {
		const certificate = selfSignedCertificate();
		const timed = await Promise.all(
			timedVariants.map(async (variant) => {
				const document = reply('text/html; charset=utf-8', Buffer.from(documents.get(variant) ?? ''));
				return { variant, server: await frontServer(origin, new Map([[path, document]]), cache, certificate) };
			}),
		);
		for (let run = 0; run < runs; run++)
			for (const { variant, server } of timed)
				samples.set(variant, [...(samples.get(variant) ?? []), await timedLoad(browser, server.url, path)]);
		if (path === TOAST_PAGE)
			for (const { variant, server } of timed) {
				if (variant === 'unhydrated' || variant === 'inline-used') continue;
				const values: number[] = [];
				for (let run = 0; run < runs; run++) values.push(Math.round(await firstAnswer(browser, server.url)));
				answers[variant] = { median: median(values), min: Math.min(...values), max: Math.max(...values) };
			}
		for (const { server } of timed) server.close();
	}
	for (const [variant, group] of samples)
		timings[variant] = Object.fromEntries(
			(['fcp', 'lcp', 'load', 'task'] as const).map((name) => {
				const values = group.map((sample) => Math.round(sample[name]));
				return [name, { median: median(values), min: Math.min(...values), max: Math.max(...values) }];
			}),
		);
	for (const server of servers.values()) server.close();
	return { path, loads, layers, worker, composition, changedByHydration, timings, answers, failures };
}

type Report = Awaited<ReturnType<typeof probePage>>;

function print(report: Report): void {
	const kb = (bytes: number) => (bytes / 1024).toFixed(1);
	const kinds = ['html', 'css', 'js', 'data', 'font', 'image', 'other'];
	console.log(`\n## ${report.path}\n\n| Variant | Requests | Total KB | ${kinds.join(' | ')} |`);
	console.log(`|---|--:|--:|${kinds.map(() => '--:').join('|')}|`);
	for (const [variant, load] of Object.entries(report.loads)) {
		const cells = kinds.map((kind) => {
			const line = load.byKind[kind];
			return line ? `${kb(line.wire)} (${line.requests})` : '0';
		});
		console.log(`| ${variant} | ${load.requests} | ${kb(load.wire)} | ${cells.join(' | ')} |`);
	}
	console.log('\n| Script layer | Files | KB | Ran by rest |\n|---|--:|--:|--:|');
	for (const [layer, use] of Object.entries(report.layers))
		console.log(`| ${layer} | ${use.files} | ${kb(use.wire)} | ${Math.round((use.ranOf / use.wire) * 100)} % |`);
	console.log(`\nservice worker install: ${report.worker?.requests} requests, ${kb(report.worker?.wire ?? 0)} KB`);
	console.log(`composition (gzip bytes): ${JSON.stringify(report.composition)}`);
	console.log(`share of the first screen hydration changes: ${JSON.stringify(report.changedByHydration)}`);
	if (Object.keys(report.timings).length > 0) {
		console.log('\n| Variant | FCP ms | LCP ms | load ms | main thread ms |\n|---|--:|--:|--:|--:|');
		const cell = (value: { median: number; min: number; max: number }) => `${value.median} (${value.min}–${value.max})`;
		for (const [variant, line] of Object.entries(report.timings))
			console.log(`| ${variant} | ${cell(line.fcp)} | ${cell(line.lcp)} | ${cell(line.load)} | ${cell(line.task)} |`);
	}
	if (Object.keys(report.answers).length > 0)
		console.log(`first answered press, ms: ${JSON.stringify(report.answers)}`);
	for (const failure of report.failures) console.log(`DIFFERS ${failure}`);
}

async function main() {
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const paths = (argument('paths') ?? `/impressum,/docs/foundation/principles,/,${TOAST_PAGE}`).split(',');
	const runs = Number(argument('runs') ?? 5);
	const browser = await chromium.launch({
		executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
		args: ['--ignore-certificate-errors'],
	});
	const cache = new Map<string, Reply>();
	const reports: Report[] = [];
	for (const path of paths) reports.push(await probePage(browser, origin, path, runs, cache));
	await browser.close();
	if (process.argv.includes('--json')) console.log(JSON.stringify(reports, null, 2));
	else for (const report of reports) print(report);
	if (reports.some((report) => report.failures.length > 0)) process.exitCode = 1;
}

await main();
