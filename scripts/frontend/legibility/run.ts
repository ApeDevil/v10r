/**
 * Legibility check: opens the public pages of the build that was just made, puts each through every
 * palette, light and dark, and names every text below 4.5:1 against what is painted behind it, and
 * every switch, radio button and checkbox a screen reader would announce without a name.
 *
 *   NODE_ENV=production bun run build
 *   set -a; . ./.env.placeholder; set +a
 *   bun run quality:legibility [--paths /ced,/showcases/interop] [--every-page] [--phone] [--json <file>] [--port 4186]
 *
 * Not judged: text over a picture or a gradient (counted), a disabled control (WCAG 1.4.3 exempts
 * it), an ornament (`data-ornament`), generated content, and what only appears after a press. The
 * pages that read the database are rendered on a Postgres in memory; needs `bun` on the PATH.
 */
import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type BrowserContext, chromium } from 'playwright';
import { configurationNamed, PLATFORM_VARIABLES } from '../../cost/infrastructure-footprint/configurations.ts';
import { type FaintText, measureText } from './measure-text.ts';

const MINIMUM_CONTRAST = 4.5;
const TABS = 4;
const PALETTES = [...readFileSync('src/app.css', 'utf8').matchAll(/^\[data-palette="(\w+)"\] \{/gm)].map(
	([, id]) => id,
);
const NAMED_ROLES = new Set(['switch', 'radio', 'checkbox']);

const argument = (name: string) => {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
};
const PORT = Number(argument('port') ?? 4186);

/** Files the site serves inside a frame or before the application: they carry no palette. */
const NOT_A_PAGE = /^\/(offline|3d\/view)$|^\/ontology\/_perspective\/|\.glyph$|\/(experience|package-browser)$/;
/** Pages that read the database, which the served build does not have. */
const DATABASE_PAGE = /^\/blog$|^\/showcases\/(cycle|jobs|workers)(\/|$)/;
/** Hundreds of pages drawn by one template: every n-th of them stands for the rest. */
const SAMPLED: readonly [family: RegExp, every: number][] = [
	[/^\/docs\/.+\/.+/, 12],
	[/^\/ontology\/.+/, 40],
];

function publicPages(): string[] {
	const files = readdirSync('.vercel/output/static', { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.html') && !/^(de|ru)(\/|\.)/.test(file))
		.map((file) => `/${file.replace(/(^|\/)index\.html$|\/_(form|signed-out)\.html$|\.html$/, '')}`);
	const routes = readdirSync('src/routes/[[locale=locale]]/(public)', { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('+page.svelte') && !file.includes('['))
		.map((file) => `/${file.replace(/\/?\+page\.svelte$/, '')}`);
	const pages = [...new Set([...files, ...routes, '/auth/login'])].filter((path) => !NOT_A_PAGE.test(path)).sort();
	if (process.argv.includes('--every-page')) return pages;
	const passed = new Map<RegExp, number>();
	return pages.filter((path) => {
		const sample = SAMPLED.find(([family]) => family.test(path));
		if (!sample) return true;
		const seen = passed.get(sample[0]) ?? 0;
		passed.set(sample[0], seen + 1);
		return seen % sample[1] === 0;
	});
}

interface PageReport {
	path: string;
	measured: number;
	overImages: number;
	faint: FaintText[];
	unnamed: string[];
	failed?: string;
}

async function examine(context: BrowserContext, path: string): Promise<PageReport> {
	const page = await context.newPage();
	const empty = { path, measured: 0, overImages: 0, faint: [], unnamed: [] };
	try {
		const answer = await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'load', timeout: 30_000 });
		if (!answer?.ok()) return { ...empty, failed: `answered ${answer?.status()}` };
		await page.waitForFunction(() => document.body.innerText.trim().length > 0, undefined, { timeout: 20_000 });
		await page.waitForTimeout(500);
		await page.evaluate(() => {
			for (const details of document.querySelectorAll('details')) details.open = true;
		});
		const devtools = await context.newCDPSession(page);
		const { nodes } = await devtools.send('Accessibility.getFullAXTree');
		const unnamed = nodes
			.filter(({ ignored, role, name }) => !ignored && NAMED_ROLES.has(role?.value) && !name?.value?.trim())
			.map(({ role }) => role?.value as string);
		const measurement = await page.evaluate(measureText, { palettes: PALETTES, minimum: MINIMUM_CONTRAST });
		return { path, unnamed, ...measurement, failed: measurement.measured === 0 ? 'no text to read' : undefined };
	} catch (error) {
		return { ...empty, failed: String(error).split('\n')[0] };
	} finally {
		await page.close();
	}
}

async function renderDatabasePages(paths: string[]): Promise<Record<string, { status: number; body: string }>> {
	if (paths.length === 0) return {};
	const run = promisify(execFile);
	const workDirectory = mkdtempSync(join(tmpdir(), 'v10r-legibility-'));
	try {
		await run('bun', ['scripts/cost/infrastructure-footprint/schema-dump.ts', workDirectory]);
		const rendered = await run(
			process.execPath,
			['--experimental-strip-types', 'scripts/frontend/legibility/database-pages.ts', workDirectory, paths.join()],
			{
				maxBuffer: 64 * 1024 * 1024,
				env: {
					PATH: process.env.PATH,
					HOME: workDirectory,
					...PLATFORM_VARIABLES,
					...configurationNamed('without-redis').variables,
				},
			},
		);
		return JSON.parse(rendered.stdout);
	} finally {
		rmSync(workDirectory, { recursive: true, force: true });
	}
}

const paths = argument('paths')?.split(',') ?? publicPages();
const database = await renderDatabasePages(paths.filter((path) => DATABASE_PAGE.test(path)));
const browser = await chromium.launch({
	executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const server = spawn(
	process.execPath,
	['--experimental-strip-types', 'scripts/perf/serve-build-output.ts', '--port', String(PORT)],
	{ env: { ...process.env, VERCEL: '1', VERCEL_ENV: 'production' }, stdio: 'ignore' },
);
const reports: PageReport[] = [];
try {
	for (let attempt = 0; attempt < 60; attempt += 1) {
		const ready = await fetch(`http://localhost:${PORT}/impressum`).then(
			({ ok }) => ok,
			() => false,
		);
		if (ready) break;
		await new Promise((done) => setTimeout(done, 250));
	}
	const phone = process.argv.includes('--phone');
	const context = await browser.newContext({
		serviceWorkers: 'block',
		viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
		userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
	});
	for (const [path, { status, body }] of Object.entries(database))
		await context.route(`http://localhost:${PORT}${path}`, (route) =>
			route.fulfill({ status, contentType: 'text/html', body }),
		);
	const queue = paths.filter((path) => !(database[path]?.status >= 300 && database[path].status < 400));
	await Promise.all(
		Array.from({ length: TABS }, async () => {
			for (let path = queue.shift(); path !== undefined; path = queue.shift())
				reports.push(await examine(context, path));
		}),
	);
} finally {
	await browser.close();
	server.kill();
}

reports.sort((a, b) => a.path.localeCompare(b.path));
const jsonFile = argument('json');
if (jsonFile) writeFileSync(jsonFile, JSON.stringify(reports, null, '\t'));

for (const { path, faint, unnamed, failed } of reports) {
	if (failed) console.log(`${path}: ${failed}`);
	if (unnamed.length > 0)
		console.log(`${path}: ${unnamed.length} without a name (${[...new Set(unnamed)].join(', ')})`);
	const worst = new Map<string, FaintText & { looks: Set<string> }>();
	for (const text of faint) {
		const known = worst.get(text.element);
		const looks = known?.looks ?? new Set<string>();
		looks.add(text.look);
		if (!known || text.ratio < known.ratio) worst.set(text.element, { ...text, looks });
	}
	for (const { ratio, element, text, look, looks } of worst.values())
		console.log(`${path}: ${ratio} "${text}" ${element} (${look}, ${looks.size} looks)`);
}
const total = (count: (report: PageReport) => number) => reports.reduce((sum, report) => sum + count(report), 0);
const problems = total(({ faint, unnamed, failed }) => faint.length + unnamed.length + (failed ? 1 : 0));
console.log(
	`${reports.length} pages, ${PALETTES.length} palettes in light and dark: ${total(({ measured }) => measured)} readings, ` +
		`${total(({ faint }) => faint.length)} below ${MINIMUM_CONTRAST}:1, ${total(({ unnamed }) => unnamed.length)} controls without a name, ` +
		`${total(({ overImages }) => overImages)} over a picture and not judged.`,
);
process.exitCode = problems > 0 ? 1 : 0;
