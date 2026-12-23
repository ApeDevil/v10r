import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { type Browser, chromium, type Page } from 'playwright';
import { localOrigin } from '../playground-benchmark/trial-line.ts';
import { type ActivationMoments, type ActivationSample, PAGE_PROBE, type SwitchSample } from './page-probe.ts';
import { summarize } from './summary.ts';

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

const builds = (argument('builds') ?? 'build=http://localhost:4180').split(',').map((entry) => {
	const [name, origin] = entry.split('=');
	return { name, origin: localOrigin(origin) };
});
const visits = Number(argument('visits') ?? 3);
const cycles = Number(argument('cycles') ?? 12);
const rates = (argument('cpu') ?? '1,4').split(',').map(Number);
const modes = (argument('modes') ?? 'plain').split(',') as ProbeMode[];
const variants = (argument('variants') ?? 'eager,adaptive').split(',');
const out = argument('out');

const REST_MS = 150;

type ProbeMode = 'plain' | 'no-scan' | 'inspector';

export interface VisitLine {
	build: string;
	variant: string;
	mode: ProbeMode;
	cpu: number;
	visit: number;
	load: number;
	samples: ActivationSample[];
	switches: SwitchSample[];
	reimportMs: number[];
	heapKb: { open: number; closed: number };
	errors: string[];
}

const probe = <T>(page: Page, call: string, ...input: unknown[]): Promise<T> =>
	page.evaluate(
		([name, values]) =>
			(globalThis as unknown as { __afsRepeat: Record<string, (...v: unknown[]) => unknown> }).__afsRepeat[
				name as string
			](...(values as unknown[])) as never,
		[call, input] as const,
	) as Promise<T>;

async function visit(browser: Browser, build: (typeof builds)[number], variant: string, mode: ProbeMode, cpu: number) {
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
	await context.addInitScript(PAGE_PROBE);
	if (mode === 'inspector')
		await context.addInitScript((key) => sessionStorage.setItem(key, '1'), `afs-playground:${variant}:inspector-open`);
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	const heapKb = async () => {
		await cdp.send('HeapProfiler.collectGarbage');
		const { metrics } = await cdp.send('Performance.getMetrics');
		return (metrics.find((entry) => entry.name === 'JSHeapUsedSize')?.value ?? 0) / 1024;
	};
	await page.goto(`${build.origin}/showcases/supply/desk/${variant}`, { waitUntil: 'load' });
	await probe(page, 'ready');
	const bar = page.getByRole('toolbar', { name: /activity bar/i });
	const sheetButton = bar.getByRole('button', { name: 'Budget sheet', exact: true });
	const toolButton = page
		.getByRole('toolbar', { name: 'Budget sheet commands' })
		.getByRole('button', { name: 'Column summary' });
	const closeSheet = async () => {
		await page.getByRole('button', { name: 'Close Budget sheet' }).click();
		await page.getByTestId('supply-sheet').waitFor({ state: 'detached' });
	};
	const before = new Set(await probe<string[]>(page, 'scripts'));
	await sheetButton.click();
	await page.getByTestId('supply-sheet').waitFor();
	const [sheetScript] = (await probe<string[]>(page, 'scripts')).filter((url) => !before.has(url));
	await toolButton.click();
	await page.getByTestId('column-summary').waitFor();
	await bar.getByRole('button', { name: 'Notes', exact: true }).click();
	await page.getByTestId('supply-document').waitFor();
	await page.getByRole('tab', { name: 'Budget sheet' }).click();
	await page.waitForTimeout(500);
	if (mode === 'no-scan') await probe(page, 'hideResourceEntries');
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });

	const activation = async (prefix: string, act: () => Promise<void>) => {
		await page.waitForTimeout(REST_MS);
		await probe(page, 'watch', prefix);
		await act();
		return probe<ActivationMoments>(page, 'result');
	};
	const samples: ActivationSample[] = [];
	const switches: SwitchSample[] = [];
	for (let cycle = 1; cycle <= cycles; cycle += 1) {
		await closeSheet();
		for (const [unit, prefix, control] of [
			['panel', 'panel:sheet:', sheetButton],
			['tool', 'tool:column-summary:', toolButton],
		] as const) {
			const at = await activation(prefix, () => control.click());
			samples.push({
				unit,
				cycle,
				codeMs: at.settledAt - at.requestedAt,
				mountMs: at.mountedAt - at.settledAt,
				shownMs: at.shownAt - at.requestedAt,
				drawnMs: at.drawnAt - at.requestedAt,
				framesBeforeMount: at.framesBeforeMount,
				scanMs: at.scanMs,
				resourceEntries: at.resourceEntries,
			});
		}
		await page.getByRole('tab', { name: 'Notes' }).click();
		const back = await activation('panel:sheet:', () => page.getByRole('tab', { name: 'Budget sheet' }).click());
		switches.push({ cycle, shownMs: back.shownAt - back.pressedAt });
	}
	const reimportMs = sheetScript ? await probe<number[]>(page, 'reimport', sheetScript, cycles) : [];
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
	const open = await heapKb();
	await closeSheet();
	await page.waitForTimeout(REST_MS);
	const closed = await heapKb();
	await context.close();
	return { samples, switches, reimportMs, heapKb: { open, closed }, errors };
}

const recorded = argument('from');
if (recorded) {
	const text = gunzipSync(readFileSync(recorded)).toString('utf-8');
	const lines = text.split('\n').filter(Boolean);
	console.log(summarize(lines.map((line) => JSON.parse(line) as VisitLine)));
	process.exit(0);
}

const plan = Array.from({ length: visits }, (_, index) =>
	rates.flatMap((cpu) =>
		builds.flatMap((build) =>
			modes.flatMap((mode) => variants.map((variant) => ({ build, mode, variant, cpu, visit: index + 1 }))),
		),
	),
).flatMap((round, index) => (index % 2 === 0 ? round : round.reverse()));

if (loadavg()[0] > cpus().length / 2) console.error(`warning: load average ${loadavg()[0]}`);
if (out) mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
	args: ['--disable-component-update', '--disable-background-networking'],
});
const lines: VisitLine[] = [];
for (const step of plan) {
	const reading = await visit(browser, step.build, step.variant, step.mode, step.cpu);
	const line: VisitLine = { ...step, build: step.build.name, load: loadavg()[0], ...reading };
	lines.push(line);
	if (out) appendFileSync(out, `${JSON.stringify(line)}\n`);
}
await browser.close();
console.log(summarize(lines));
