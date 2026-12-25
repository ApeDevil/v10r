/**
 * State architectures probe: the same edits through each sheet editor of
 * `pattern-library/bench/state-architectures`, in a production build in headless Chromium.
 *
 *   node --experimental-strip-types scripts/perf/state-architectures-probe.ts [--runs 5] [--throttle 4] [--orders] [--write]
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, chromium, type Page } from 'playwright';
import { build } from 'vite';

const args = process.argv.slice(2);
const option = (name: string, fallback: number) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? Number(args[at + 1]) : fallback;
};
const RUNS = option('runs', 5);
const THROTTLE = option('throttle', 4);
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const BENCH = join(ROOT, 'pattern-library/bench/state-architectures');
const SIZES = [130, 1300, 10_000];
const HELD_SHEETS = 4;

const bundled = (input: string, outDir: string, external: RegExp[] = []) =>
	build({
		configFile: false,
		root: ROOT,
		logLevel: 'error',
		publicDir: false,
		plugins: [svelte({ configFile: false })],
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: {
				input,
				external,
				preserveEntrySignatures: 'strict',
				output: { entryFileNames: 'page.js', format: 'es' },
			},
		},
	});

async function served(dir: string) {
	const server = createServer((request, response) => {
		if (request.url === '/page.js')
			response.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(dir, 'page.js')));
		else
			response
				.writeHead(200, { 'content-type': 'text/html' })
				.end('<!doctype html><title>Sheets</title><body><script type="module" src="/page.js"></script>');
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return { origin: `http://localhost:${(server.address() as AddressInfo).port}/`, stop: () => server.close() };
}

/** Compressed code of one editor, without Svelte and the formula evaluator that every one of them uses. */
async function codeBytes(): Promise<Record<string, number>> {
	const sizes: Record<string, number> = {};
	for (const name of ['current', 'minimal', 'incremental']) {
		const dir = mkdtempSync(join(tmpdir(), 'state-size-'));
		await bundled(join(BENCH, `${name}-editor.svelte.ts`), dir, [/^svelte/, /desk\/formula/, /spreadsheet-cells/]);
		sizes[name] = gzipSync(readFileSync(join(dir, 'page.js'))).length;
		rmSync(dir, { recursive: true });
	}
	return sizes;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const spread = (values: number[]) => ({
	median: round(median(values)),
	min: round(Math.min(...values)),
	max: round(Math.max(...values)),
});
const round = (value: number) => Math.round(value * 100) / 100;

async function openPage(browser: Browser, origin: string): Promise<Page> {
	const page = await (await browser.newContext()).newPage();
	await page.goto(origin);
	await page.waitForFunction(() => 'sheetProbe' in window);
	return page;
}

async function heapAfter(page: Page, name: string | null, cells: number): Promise<number> {
	const cdp = await page.context().newCDPSession(page);
	await page.evaluate(([editor, size, count]) => window.sheetProbe.hold(editor as never, size, count), [
		name,
		cells,
		HELD_SHEETS,
	] as const);
	for (let at = 0; at < 3; at++) await cdp.send('HeapProfiler.collectGarbage');
	const { usedSize } = await cdp.send('Runtime.getHeapUsage');
	return usedSize;
}

const dir = mkdtempSync(join(tmpdir(), 'state-architectures-'));
await bundled(join(BENCH, 'mount-page.ts'), dir);
const { origin, stop } = await served(dir);
const browser = await chromium.launch({ executablePath: CHROMIUM });
const first = await openPage(browser, origin);
const editors = await first.evaluate(() => window.sheetProbe.editors);

const report = [];
for (const cells of SIZES) {
	const runs = new Map(editors.map((name) => [name, [] as { key: number; commit: number; foreign: number }[]]));
	const heaps = new Map(editors.map((name) => [name, [] as number[]]));
	for (let run = 0; run < RUNS; run++) {
		for (const name of run % 2 ? editors.toReversed() : editors) {
			const page = await openPage(browser, origin);
			const empty = await heapAfter(page, null, cells);
			heaps.get(name)?.push((await heapAfter(page, name, cells)) - empty);
			await page.evaluate(() => window.sheetProbe.hold(null, 0, 0));
			const cdp = await page.context().newCDPSession(page);
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
			runs
				.get(name)
				?.push(await page.evaluate(([editor, size]) => window.sheetProbe.times(editor, size), [name, cells] as const));
			await page.context().close();
		}
	}
	for (const name of editors) {
		const trace = await first.evaluate(([editor, size]) => window.sheetProbe.trace(editor, size), [
			name,
			cells,
		] as const);
		const drafts = await first.evaluate(
			async ([editor, size]) => {
				await window.sheetProbe.hold(editor, size, 1);
				return window.sheetProbe.storedCharacters();
			},
			[name, cells] as const,
		);
		const times = runs.get(name) ?? [];
		report.push({
			editor: name,
			cells,
			keyMs: spread(times.map(({ key }) => key)),
			commitMs: spread(times.map(({ commit }) => commit)),
			foreignChangeMs: spread(times.map(({ foreign }) => foreign)),
			heapKbPerSheet: spread((heaps.get(name) ?? []).map((bytes) => bytes / HELD_SHEETS / 1024)),
			draftCharacters: drafts,
			trace,
		});
	}
}
const orders = args.includes('--orders')
	? await Promise.all(
			editors.map(async (name) => {
				const page = await openPage(browser, origin);
				const found = await page.evaluate(
					async (editor) => ({
						interrupted: await window.sheetProbe.orders(editor, { steps: 5, tabs: 1, interruptions: true }),
						twoTabs: await window.sheetProbe.orders(editor, { steps: 5, tabs: 2, interruptions: false }),
						delayed: await window.sheetProbe.orders(editor, {
							steps: 7,
							tabs: 1,
							interruptions: false,
							delays: true,
						}),
					}),
					name,
				);
				return { editor: name, ...found };
			}),
		)
	: undefined;
const results = {
	environment: { chromium: browser.version(), processor: cpus()[0].model, throttle: THROTTLE, runs: RUNS },
	codeBytes: await codeBytes(),
	report,
	orders,
};
await browser.close();
stop();
rmSync(dir, { recursive: true });

if (args.includes('--write')) writeFileSync(join(BENCH, 'results.json'), `${JSON.stringify(results, null, '\t')}\n`);
console.log(results.environment, results.codeBytes);
console.table(
	report.map(({ trace, keyMs, commitMs, foreignChangeMs, heapKbPerSheet, ...row }) => ({
		...row,
		key: keyMs.median,
		commit: commitMs.median,
		foreign: foreignChangeMs.median,
		heapKb: heapKbPerSheet.median,
		cellsRead: trace.map((step) => step.cellsRead).join(' '),
		textsWritten: trace.map((step) => step.textsWritten).join(' '),
	})),
);
if (orders) console.log(JSON.stringify(orders, null, 1));
