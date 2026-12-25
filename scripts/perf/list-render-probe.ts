/**
 * List render probe: what `VirtualList` does per scrolled frame, key press and edit, counted in a
 * production build of a fixture page, for the working tree and optionally a git revision of it.
 *
 *   node --experimental-strip-types scripts/perf/list-render-probe.ts [--against <ref>] [--full] [--key] [--runs 3] [--throttle 4] [--rows 10000] [--json]
 *
 * Counts are exact and repeat; times come from headless Chromium on a shared machine.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Browser, chromium } from 'playwright';
import { build, type Plugin } from 'vite';
import type { EditName } from './list-render/list-page.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const AGAINST = option('against');
const RUNS = Number(option('runs') ?? 3);
const THROTTLE = Number(option('throttle') ?? 4);
const ROWS = Number(option('rows') ?? 10_000);
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const LIST_DIR = 'src/lib/components/primitives/virtual-list/';
const FRAMES = 120;
const KEYS = 30;
const REPEATS = 5;
const LATE_FRAME_MS = 25;

const SCROLLS = { 'scroll 4 px a frame': 4, 'scroll 40 px a frame': 40, 'scroll 400 px a frame': 400 };
const EDITS: EditName[] = [
	'change a visible row',
	'change a row out of view',
	'append a row',
	'insert a row at the top',
	'remove a visible row',
];

const atRevision = (ref: string): Plugin => ({
	name: 'list-at-revision',
	enforce: 'pre',
	load(id) {
		const path = id.slice(ROOT.length + 1);
		if (id.includes('?') || !path.startsWith(LIST_DIR)) return null;
		return execFileSync('git', ['show', `${ref}:${path}`], { cwd: ROOT, encoding: 'utf8' });
	},
});

async function builtPage(ref?: string): Promise<string> {
	const outDir = mkdtempSync(join(tmpdir(), 'list-render-'));
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'warn',
		publicDir: false,
		plugins: [...(ref ? [atRevision(ref)] : []), svelte({ configFile: false })],
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/list-render/mount-page.ts'),
				output: { entryFileNames: 'page.js', assetFileNames: 'page[extname]' },
			},
		},
	});
	writeFileSync(
		join(outDir, 'index.html'),
		'<!doctype html><html lang="en"><title>List</title><link rel="stylesheet" href="page.css"><body><script type="module" src="page.js"></script>',
	);
	return outDir;
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

async function served(dir: string) {
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const file = path === '/' ? 'index.html' : path.slice(1);
		try {
			const body = readFileSync(join(dir, file));
			response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body);
		} catch {
			response.writeHead(404).end();
		}
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return { origin: `http://localhost:${(server.address() as AddressInfo).port}/`, stop: () => server.close() };
}

function watchList() {
	const list = document.querySelector('[role=listbox]') as HTMLElement;
	const seen = { rowsMade: 0, attributes: 0, texts: 0 };
	const read = (records: MutationRecord[]) => {
		for (const record of records) {
			if (record.type === 'attributes') seen.attributes++;
			else if (record.type === 'characterData') seen.texts++;
			else
				for (const node of record.addedNodes) {
					if (node instanceof Element && node.getAttribute('role') === 'option') seen.rowsMade++;
					else if (node instanceof Text) seen.texts++;
				}
		}
	};
	const observer = new MutationObserver(read);
	observer.observe(list, { subtree: true, childList: true, attributes: true, characterData: true });
	(window as unknown as { taken: () => unknown }).taken = () => {
		read(observer.takeRecords());
		const result = { ...seen, ...window.listPage.take() };
		Object.assign(seen, { rowsMade: 0, attributes: 0, texts: 0 });
		return result;
	};
}

interface Counts {
	slices: number;
	contents: number;
	rowsMade: number;
	attributes: number;
	texts: number;
}
interface Step extends Counts {
	workMs: number;
	scriptMs: number;
	layoutMs: number;
	lateFrames: number;
	slowestFrameMs: number;
}

async function measured(browser: Browser, origin: string, query: string): Promise<Record<string, Step>> {
	const page = await browser.newPage({ viewport: { width: 1024, height: 800 } });
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Performance.enable');
	await page.goto(`${origin}?rows=${ROWS}${query}`);
	await page.locator('[role=option]').first().waitFor();
	await page.evaluate(watchList);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

	const spentMs = async () => {
		const { metrics } = await cdp.send('Performance.getMetrics');
		const of = (metric: string) => (metrics.find(({ name }) => name === metric)?.value ?? 0) * 1000;
		return {
			work: of('TaskDuration'),
			script: of('ScriptDuration'),
			layout: of('LayoutDuration') + of('RecalcStyleDuration'),
		};
	};
	const steps: Record<string, Step> = {};
	const step = async (name: string, count: number, act: () => Promise<number[]>) => {
		await page.evaluate(() => (window as unknown as { taken: () => unknown }).taken());
		const before = await spentMs();
		const gaps = await act();
		const after = await spentMs();
		const counts = (await page.evaluate(() => (window as unknown as { taken: () => unknown }).taken())) as Counts;
		steps[name] = {
			...(Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, value / count])) as unknown as Counts),
			workMs: (after.work - before.work) / count,
			scriptMs: (after.script - before.script) / count,
			layoutMs: (after.layout - before.layout) / count,
			lateFrames: gaps.filter((gap) => gap > LATE_FRAME_MS).length,
			slowestFrameMs: Math.max(0, ...gaps),
		};
	};
	const reset = () => page.evaluate(() => document.querySelector('[role=listbox]')?.scrollTo(0, 0));

	for (const [name, pixels] of Object.entries(SCROLLS)) {
		await reset();
		await page.waitForTimeout(200);
		await step(name, FRAMES, () =>
			page.evaluate(
				async ([distance, frames]) => {
					const list = document.querySelector('[role=listbox]') as HTMLElement;
					const gaps: number[] = [];
					let last = await new Promise<number>(requestAnimationFrame);
					for (let at = 0; at < frames; at++) {
						list.scrollTop += distance;
						const now = await new Promise<number>(requestAnimationFrame);
						gaps.push(now - last);
						last = now;
					}
					return gaps;
				},
				[pixels, FRAMES],
			),
		);
	}
	await reset();
	await page.waitForTimeout(200);
	await page.locator('[role=listbox]').focus();
	await step('arrow key', KEYS, async () => {
		for (let at = 0; at < KEYS; at++) {
			await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown' });
			await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown' });
		}
		return [];
	});
	await reset();
	await page.waitForTimeout(200);
	for (const name of EDITS) {
		await step(name, REPEATS, () =>
			page.evaluate(
				async ([edit, repeats]) => {
					for (let at = 0; at < repeats; at++) {
						window.listPage.edit(edit);
						await new Promise(requestAnimationFrame);
					}
					return [];
				},
				[name, REPEATS] as const,
			),
		);
	}
	await page.close();
	return steps;
}

async function followsItems(browser: Browser, origin: string, query: string) {
	const page = await browser.newPage();
	await page.goto(`${origin}?rows=${ROWS}&notes${query}`);
	const list = page.locator('[role=listbox]');
	await list.focus();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await list
		.getByRole('option')
		.nth(2)
		.locator('input')
		.evaluate((input: HTMLInputElement) => {
			input.value = 'mine';
		});
	await page.evaluate(() => window.listPage.edit('insert a row at the top'));
	const seen = await list.evaluate((element) => {
		const active = document.getElementById(element.getAttribute('aria-activedescendant') ?? '');
		const noted = [...element.querySelectorAll('input')].find((input) => input.value === 'mine');
		return {
			focusStaysOnList: document.activeElement === element,
			activeRow: active?.children[1]?.textContent,
			positionRead: active?.getAttribute('aria-posinset'),
			noteIsOn: noted?.closest('[role=option]')?.children[1]?.textContent,
		};
	});
	await page.close();
	return seen;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const rounded = (value: number) => Math.round(value * 100) / 100;

function summary(runs: Record<string, Step>[]) {
	return Object.fromEntries(
		Object.keys(runs[0]).map((name) => {
			const of = (key: keyof Step) => runs.map((run) => run[name][key]);
			const spread = (key: keyof Step) =>
				`${rounded(median(of(key)))} (${rounded(Math.min(...of(key)))}–${rounded(Math.max(...of(key)))})`;
			return [
				name,
				{
					...Object.fromEntries(
						(['slices', 'contents', 'rowsMade', 'attributes', 'texts'] as const).map((key) => [
							key,
							rounded(median(of(key))),
						]),
					),
					workMs: spread('workMs'),
					scriptMs: spread('scriptMs'),
					layoutMs: spread('layoutMs'),
					lateFrames: spread('lateFrames'),
					slowestFrameMs: spread('slowestFrameMs'),
				},
			];
		}),
	);
}

const arms: { name: string; ref?: string; query: string }[] = [
	...(AGAINST ? [{ name: AGAINST, ref: AGAINST, query: '' }] : []),
	{ name: 'working tree', query: '' },
	...(args.includes('--key') ? [{ name: 'working tree, keyed by id', query: '&key=id' }] : []),
	...(args.includes('--full') ? [{ name: 'every row, content-visibility', query: '&list=full&key=id' }] : []),
];
const pages = new Map<string | undefined, string>();
for (const ref of new Set(arms.map((arm) => arm.ref))) pages.set(ref, await builtPage(ref));
const browser = await chromium.launch({ executablePath: CHROMIUM });
const following: Record<string, unknown> = {};
for (const arm of arms) {
	if (arm.query.includes('list=full')) continue;
	const { origin, stop } = await served(pages.get(arm.ref) as string);
	following[arm.name] = await followsItems(browser, origin, arm.query);
	stop();
}
const results = new Map(arms.map((arm) => [arm.name, [] as Record<string, Step>[]]));
for (let run = 0; run < RUNS; run++) {
	for (const arm of arms) {
		const { origin, stop } = await served(pages.get(arm.ref) as string);
		results.get(arm.name)?.push(await measured(browser, origin, arm.query));
		stop();
	}
}
await browser.close();
for (const dir of pages.values()) rmSync(dir, { recursive: true });

const report = Object.fromEntries([...results].map(([name, runs]) => [name, summary(runs)]));
if (args.includes('--json')) console.log(JSON.stringify({ report, following }, null, '\t'));
else
	for (const [name, steps] of Object.entries(report)) {
		console.log(`\n${name} (${ROWS} rows, ${THROTTLE}x CPU throttle, ${RUNS} runs)`);
		console.table(steps);
	}
if (!args.includes('--json')) {
	console.log('\nRow 2 active with a note in it, then a row inserted at the top');
	console.table(following);
}
