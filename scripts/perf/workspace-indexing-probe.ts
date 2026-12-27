/**
 * Workspace indexing probe: the same documents indexed on the page and in a worker, how long the page stands still,
 * how fast a cancel takes hold, and whether the remote version sends anything without consent.
 *
 *   node --experimental-strip-types scripts/perf/workspace-indexing-probe.ts [--rounds 9] [--picture <file.png>] [--write]
 *
 * It builds its own page and serves it with a simulated service on this machine. `--write` replaces
 * workspace-indexing/results.json. It fails when both places index differently or a refusal sent a request.
 */
import { deepStrictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { type Browser, chromium, type Page } from 'playwright';
import { build } from 'vite';
import { SimulatedRemote } from '#lib/workspace/simulated-remote.ts';
import type { IndexingLab, IndexingPlace, LabCircumstances } from './workspace-indexing/page.ts';

declare const lab: IndexingLab;

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ROUNDS = Number(option('rounds') ?? 9);
const PICTURE = option('picture');
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const LAB = join(ROOT, 'scripts/perf/workspace-indexing');
const KINDS = ['small', 'many', 'table'] as const;
const PLACES: IndexingPlace[] = ['page', 'worker'];
const INCLUDED = { 'transfer-bytes': 1_000_000, 'compute-seconds': 10 };

async function builtPage(): Promise<string> {
	const outDir = mkdtempSync(join(tmpdir(), 'workspace-indexing-'));
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'warn',
		publicDir: false,
		base: './',
		worker: { format: 'es' },
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: { input: join(LAB, 'page.ts'), output: { entryFileNames: 'page.js' } },
		},
	});
	copyFileSync(join(LAB, 'page.html'), join(outDir, 'index.html'));
	return outDir;
}

async function served(dir: string) {
	const asked: string[] = [];
	const remote = new SimulatedRemote({ included: INCLUDED });
	const server = createServer(async (request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		asked.push(`${request.method} ${request.url}`);
		if (path === '/remote') {
			const answer = await remote.send(new Uint8Array(await buffer(request))).catch(() => null);
			response.writeHead(answer ? 200 : 429, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
			return;
		}
		try {
			const file = readFileSync(join(dir, path === '/' ? 'index.html' : join('assets', basename(path))));
			response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : 'text/javascript' }).end(file);
		} catch {
			if (path === '/page.js')
				response.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(dir, 'page.js')));
			else response.writeHead(404).end();
		}
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	const origin = `http://localhost:${(server.address() as AddressInfo).port}/`;
	return { origin, asked, remote, stop: () => server.close() };
}
type Served = Awaited<ReturnType<typeof served>>;

const round = (value: number) => Math.round(value * 10) / 10;
function spread(values: number[]) {
	const sorted = [...values].sort((a, b) => a - b);
	return { median: round(sorted[(sorted.length - 1) >> 1]), min: round(sorted[0]), max: round(sorted.at(-1) ?? 0) };
}

async function opened(browser: Browser, origin: string): Promise<Page> {
	const page = await (await browser.newContext({ deviceScaleFactor: 2 })).newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	await page.goto(origin);
	await page.waitForFunction(() => 'lab' in globalThis);
	return page;
}

async function responsiveness(browser: Browser, origin: string) {
	const rows = [];
	for (const kind of KINDS) {
		const page = await opened(browser, origin);
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Performance.enable');
		const taskMs = async () => {
			const { metrics } = await cdp.send('Performance.getMetrics');
			return (metrics.find(({ name }) => name === 'TaskDuration')?.value ?? 0) * 1000;
		};
		const documents = await page.evaluate((k) => lab.lay(k), kind);
		const samples = Object.fromEntries(PLACES.map((place) => [place, [] as Record<string, number>[]]));
		const answers: unknown[] = [];
		for (let turn = 0; turn <= ROUNDS; turn++)
			for (const place of turn % 2 ? PLACES : PLACES.toReversed()) {
				const before = await taskMs();
				const { found, outcome, ...times } = await page.evaluate((p) => lab.index(p), place);
				const busyMs = (await taskMs()) - before;
				answers.push({ found, outcome });
				if (turn > 0) samples[place].push({ ...times, busyMs });
			}
		for (const answer of answers) deepStrictEqual(answer, answers[0], 'both places index the same');
		deepStrictEqual((answers[0] as { outcome: unknown }).outcome, {
			status: 'indexed',
			indexed: documents,
			leftOut: [],
		});
		for (const place of PLACES) {
			const halfway = spread(samples[place].map(({ ms }) => ms)).median / 2;
			const cancels = [];
			for (let turn = 0; turn < ROUNDS; turn++)
				cancels.push(await page.evaluate(([p, after]) => lab.cancelled(p, after), [place, halfway] as const));
			const of = (name: string) => spread(samples[place].map((sample) => sample[name]));
			rows.push({
				kind,
				documents,
				place,
				ms: of('ms'),
				blockedMs: of('blockedMs'),
				pageBusyMs: of('busyMs'),
				progressReports: of('progress'),
				cancel: {
					outcomes: [...new Set(cancels.map(({ status }) => status))],
					noticedMs: spread(cancels.map(({ noticedMs }) => noticedMs)),
					endedMs: spread(cancels.map(({ endedMs }) => endedMs)),
				},
			});
		}
		await page.context().close();
		console.error(`responsiveness: ${kind}`);
	}
	return rows;
}

async function offline(browser: Browser, { origin, asked }: Served) {
	const page = await opened(browser, origin);
	await page.evaluate(() => lab.lay('small'));
	await page.evaluate(() => lab.startWorker());
	await page.context().setOffline(true);
	asked.length = 0;
	const attempted: string[] = [];
	page.on('request', (request) => attempted.push(request.url()));
	const { outcome, found } = await page.evaluate(() => lab.indexWithStartedWorker());
	await page.context().close();
	deepStrictEqual([outcome.status, found > 0, attempted, asked], ['indexed', true, [], []]);
	return { outcome: outcome.status, requests: attempted.length };
}

async function consent(browser: Browser, { origin, asked, remote }: Served) {
	const usable: LabCircumstances = { policy: { remote: 'ask' }, allowances: remote.allowances() };
	const spent = usable.allowances.map((allowance) => ({ ...allowance, used: allowance.included }));
	type Answer = (page: Page) => Promise<unknown>;
	const press =
		(name: string): Answer =>
		(page) =>
			page.getByRole('button', { name, exact: true }).click();
	const cases: {
		name: string;
		circumstances: LabCircumstances;
		before?: Answer;
		answer?: Answer;
		expected: unknown;
	}[] = [
		{
			name: 'not allowed',
			circumstances: { ...usable, policy: { remote: 'never' } },
			expected: { status: 'refused', reason: 'remote-not-allowed' },
		},
		{
			name: 'offline',
			circumstances: usable,
			before: (page) => page.context().setOffline(true),
			expected: { status: 'refused', reason: 'offline' },
		},
		{
			name: 'allowance used up',
			circumstances: { ...usable, allowances: spent as LabCircumstances['allowances'] },
			expected: { status: 'refused', reason: 'allowance-exhausted' },
		},
		{
			name: 'allowance not readable',
			circumstances: { ...usable, allowances: [] },
			expected: { status: 'refused', reason: 'allowance-unknown' },
		},
		{ name: 'declined', circumstances: usable, answer: press('Do not send'), expected: { status: 'declined' } },
		{
			name: 'closed with Escape',
			circumstances: usable,
			answer: (page) => page.keyboard.press('Escape'),
			expected: { status: 'declined' },
		},
		{
			name: 'connection lost while asked, then agreed',
			circumstances: usable,
			answer: async (page) => {
				await page.context().setOffline(true);
				await press('Send and index')(page);
			},
			expected: { status: 'refused', reason: 'offline' },
		},
		{
			name: 'agreed',
			circumstances: usable,
			answer: press('Send and index'),
			expected: { status: 'finished', found: 3 },
		},
	];
	const rows = [];
	for (const { name, circumstances, before, answer, expected } of cases) {
		const page = await opened(browser, origin);
		await page.evaluate(() => lab.lay('small'));
		await before?.(page);
		asked.length = 0;
		const receivedBefore = remote.received.length;
		const attempted: string[] = [];
		page.on('request', (request) => attempted.push(`${request.method()} ${new URL(request.url()).pathname}`));
		const running = page.evaluate((c) => lab.indexRemotely(c), circumstances);
		const shown = page.getByRole('dialog');
		if (answer) {
			await shown.waitFor();
			deepStrictEqual(attempted, [], 'nothing leaves while the question is open');
			if (name === 'agreed' && PICTURE) await page.screenshot({ path: PICTURE });
			await answer(page);
		}
		const outcome = await running;
		const requests = name === 'agreed' ? ['POST /remote'] : [];
		deepStrictEqual({ outcome, attempted, asked }, { outcome: expected, attempted: requests, asked: requests }, name);
		deepStrictEqual(remote.received.length - receivedBefore, requests.length);
		const used = Object.fromEntries(remote.allowances().map((allowance) => [allowance.resource, allowance.used]));
		if (name !== 'agreed') deepStrictEqual(Object.values(used), [0, 0], `${name} used something`);
		rows.push({ case: name, asked: Boolean(answer), outcome, requests: requests.length, used });
		await page.context().close();
	}
	return rows;
}

const dir = await builtPage();
const server = await served(dir);
const browser = await chromium.launch({ executablePath: CHROMIUM });
try {
	const results = {
		environment: {
			revision: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
			browser: browser.version(),
			cpu: `${cpus().length} x ${cpus()[0].model}`,
			rounds: ROUNDS,
		},
		consent: await consent(browser, server),
		offline: await offline(browser, server),
		responsiveness: await responsiveness(browser, server.origin),
	};
	if (args.includes('--write')) writeFileSync(join(LAB, 'results.json'), `${JSON.stringify(results, null, '\t')}\n`);
	else console.log(JSON.stringify(results, null, 1));
} finally {
	await browser.close();
	server.stop();
	rmSync(dir, { recursive: true, force: true });
}
