/**
 * Shell hydration probe: does the shell move between its first paint and its hydrated state? For
 * each reader state (fresh, a stored width, a pinned sidebar, phone, tablet) it records the
 * transitions that start inside the shell, the layout shift, and the rail geometry before and
 * after hydration, then checks that the intentional motion (hover expand, a live viewport resize)
 * still runs. With `--pictures <dir>` it writes one settled picture of the shell per state, so two
 * builds can be compared pixel for pixel (`--compare <dirA> <dirB>`).
 *
 *   bun run build && node --experimental-strip-types scripts/perf/serve-build-output.ts --port 4180 &
 *   node --experimental-strip-types scripts/perf/shell-hydration-probe.ts --origin http://localhost:4180 \
 *     [--paths /cost-efficiency,/ontology] [--pictures <dir>] [--json]
 *   node --experimental-strip-types scripts/perf/shell-hydration-probe.ts --compare <dirA> <dirB>
 *
 * The style cookie is fixed so every visit draws the same palette. It refuses any origin but this
 * machine.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';

interface ReaderState {
	name: string;
	viewport: { width: number; height: number };
	widthCookie?: string;
	layout?: { expanded: boolean; pinned: boolean };
	reducedMotion?: boolean;
}

const READER_STATES: ReaderState[] = [
	{ name: 'fresh', viewport: { width: 1440, height: 900 } },
	{ name: 'width-160', viewport: { width: 1440, height: 900 }, widthCookie: '160' },
	{ name: 'width-240', viewport: { width: 1440, height: 900 }, widthCookie: '240' },
	{ name: 'width-320', viewport: { width: 1440, height: 900 }, widthCookie: '320' },
	{ name: 'pinned', viewport: { width: 1440, height: 900 }, layout: { expanded: true, pinned: true } },
	{
		name: 'pinned-width-320',
		viewport: { width: 1440, height: 900 },
		widthCookie: '320',
		layout: { expanded: true, pinned: true },
	},
	{ name: 'fresh-reduced-motion', viewport: { width: 1440, height: 900 }, reducedMotion: true },
	{ name: 'tablet', viewport: { width: 800, height: 1000 } },
	{ name: 'phone', viewport: { width: 390, height: 844 } },
];

const STYLE_COOKIE = encodeURIComponent(JSON.stringify({ pid: 'P0', tid: 'T1', rid: 'R1', v: 1 }));
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

interface Geometry {
	rail: number;
	main: number;
	item: number;
}

const RECORDER = () => {
	const record = { transitions: [] as string[], shift: 0, first: null as null | Geometry };
	(window as unknown as { __shell: typeof record }).__shell = record;
	const measure = (): Geometry | null => {
		const aside = document.querySelector('aside[aria-label]');
		const main = document.getElementById('main-content');
		const item = aside?.querySelector('.rail-item');
		if (!aside || !main) return null;
		return {
			rail: aside.getBoundingClientRect().width,
			main: Number.parseFloat(getComputedStyle(main).paddingLeft),
			item: item ? item.getBoundingClientRect().height : 0,
		};
	};
	const describe = (target: EventTarget | null) => {
		const element = target as Element;
		if (element.closest?.('aside')) return element.tagName === 'ASIDE' ? 'aside' : 'aside-child';
		return element.id === 'main-content' ? 'main' : null;
	};
	document.addEventListener(
		'transitionrun',
		(event) => {
			const where = describe(event.target);
			if (where) record.transitions.push(`${where}:${event.propertyName}`);
		},
		true,
	);
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
			if (!entry.hadRecentInput) record.shift += entry.value;
	}).observe({ type: 'layout-shift', buffered: true });
	const firstPaint = () => {
		record.first = measure();
		if (!record.first) requestAnimationFrame(firstPaint);
	};
	document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(firstPaint), { once: true });
};

const MEASURE = () => {
	const aside = document.querySelector('aside[aria-label]');
	const main = document.getElementById('main-content');
	const item = aside?.querySelector('.rail-item');
	return {
		rail: aside?.getBoundingClientRect().width ?? 0,
		main: main ? Number.parseFloat(getComputedStyle(main).paddingLeft) : 0,
		item: item ? item.getBoundingClientRect().height : 0,
	};
};

function argument(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`);
	return index >= 0 ? process.argv[index + 1] : undefined;
}

function tally(names: string[]): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const name of names) counts[name] = (counts[name] ?? 0) + 1;
	return counts;
}

async function settle(page: Page, ms: number) {
	await page.waitForTimeout(ms);
}

async function probe(browser: Browser, origin: string, path: string, reader: ReaderState, pictures?: string) {
	const context = await browser.newContext({
		viewport: reader.viewport,
		userAgent: BROWSER_UA,
		reducedMotion: reader.reducedMotion ? 'reduce' : 'no-preference',
	});
	const cookies = [{ name: 'v10r_style', value: STYLE_COOKIE, url: origin }];
	if (reader.widthCookie) cookies.push({ name: 'sidebar-width', value: reader.widthCookie, url: origin });
	await context.addCookies(cookies);
	if (reader.layout)
		await context.addInitScript((layout) => {
			if (!localStorage.getItem('sidebar-state')) localStorage.setItem('sidebar-state', JSON.stringify(layout));
		}, reader.layout);
	await context.addInitScript(RECORDER);
	const page = await context.newPage();
	await page.goto(origin + path, { waitUntil: 'load' });
	await settle(page, 1500);
	const load = await page.evaluate(() => (window as unknown as { __shell: unknown }).__shell);
	const hydrated = await page.evaluate(MEASURE);
	if (pictures) {
		await page.mouse.move(reader.viewport.width - 5, reader.viewport.height - 5);
		await page.evaluate(() => window.scrollTo(0, 0));
		await settle(page, 400);
		const picture = await page.screenshot({
			clip: { x: 0, y: 0, width: Math.min(400, reader.viewport.width), height: reader.viewport.height },
		});
		writeFileSync(join(pictures, `${path.replaceAll('/', '_') || '_'}-${reader.name}.png`), picture);
	}

	const interaction: Record<string, unknown> = {};
	if (reader.viewport.width >= 1024 && !reader.layout) {
		await page.evaluate(() => {
			(window as unknown as { __shell: { transitions: string[] } }).__shell.transitions = [];
		});
		await page.mouse.move(20, reader.viewport.height / 2);
		await settle(page, 700);
		const hover = await page.evaluate(
			() => (window as unknown as { __shell: { transitions: string[] } }).__shell.transitions,
		);
		interaction.hoverTransitions = hover.length;
		interaction.hoverRail = (await page.evaluate(MEASURE)).rail;
		await page.mouse.move(reader.viewport.width - 5, reader.viewport.height / 2);
		await settle(page, 700);
		interaction.leaveRail = (await page.evaluate(MEASURE)).rail;
		await page.setViewportSize({ width: 600, height: reader.viewport.height });
		await settle(page, 400);
		interaction.narrowMain = (await page.evaluate(MEASURE)).main;
		await page.setViewportSize(reader.viewport);
		await settle(page, 400);
		interaction.wideMain = (await page.evaluate(MEASURE)).main;
	}
	await context.close();
	const record = load as { transitions: string[]; shift: number; first: Geometry | null };
	return {
		path,
		reader: reader.name,
		loadTransitions: record.transitions.length,
		byProperty: tally(record.transitions),
		layoutShift: Number(record.shift.toFixed(4)),
		firstPaint: record.first,
		hydrated,
		...interaction,
	};
}

function compare(dirA: string, dirB: string) {
	const rows = [];
	for (const file of readdirSync(dirA).filter((name) => name.endsWith('.png'))) {
		const a = PNG.sync.read(readFileSync(join(dirA, file)));
		const b = PNG.sync.read(readFileSync(join(dirB, file)));
		if (a.width !== b.width || a.height !== b.height) {
			rows.push({ file, differentPixels: 'size differs' });
			continue;
		}
		let different = 0;
		for (let index = 0; index < a.data.length; index += 4)
			if (
				a.data[index] !== b.data[index] ||
				a.data[index + 1] !== b.data[index + 1] ||
				a.data[index + 2] !== b.data[index + 2]
			)
				different += 1;
		rows.push({ file, differentPixels: different, of: a.width * a.height });
	}
	console.log(JSON.stringify(rows, null, 2));
}

async function main() {
	const dirs = process.argv.indexOf('--compare');
	if (dirs >= 0) return compare(process.argv[dirs + 1], process.argv[dirs + 2]);
	const origin = argument('origin') ?? 'http://localhost:4180';
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Only a local origin is probed.');
	const paths = (argument('paths') ?? '/cost-efficiency,/ontology').split(',');
	const pictures = argument('pictures');
	if (pictures) mkdirSync(pictures, { recursive: true });
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
	const rows = [];
	for (const path of paths)
		for (const reader of READER_STATES) rows.push(await probe(browser, origin, path, reader, pictures));
	await browser.close();
	if (process.argv.includes('--json')) return console.log(JSON.stringify(rows, null, 2));
	console.log(
		'| Page | Reader | Load transitions | Layout shift | First paint rail/main/item | Hydrated rail/main/item | Hover transitions | Hover rail | Resize main 600→wide |',
	);
	console.log('|---|---|--:|--:|---|---|--:|--:|---|');
	const geometry = (g: Geometry | null) => (g ? `${g.rail}/${g.main}/${g.item}` : '–');
	for (const row of rows)
		console.log(
			`| ${row.path} | ${row.reader} | ${row.loadTransitions} | ${row.layoutShift} | ${geometry(row.firstPaint)} | ${geometry(row.hydrated)} | ${row.hoverTransitions ?? '–'} | ${row.hoverRail ?? '–'} | ${row.narrowMain ?? '–'}→${row.wideMain ?? '–'} |`,
		);
}

await main();
