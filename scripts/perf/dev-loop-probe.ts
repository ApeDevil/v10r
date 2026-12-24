/**
 * Dev loop probe: how long the dev server takes to show a working page, a reload and an edit, for
 * two or more checkouts of the repository. The checkouts take turns, and their order rotates every
 * lap. Give one revision twice under two names to read the noise.
 *
 *   set -a; . ./.env.placeholder; set +a
 *   node --experimental-strip-types scripts/perf/dev-loop-probe.ts base=../base twin=../twin lean=../lean \
 *     [--laps 8] [--edits 3] [--page /showcases/forms/basics/contact] [--out samples.json]
 *
 * Lap 0 fills Vite's dependency cache and is not reported. Files are watched natively, without the
 * one-second polling of vite.config.ts. A page works once it is hydrated and the last update pushed to
 * it, style sheet included, is in. Edited files are put back.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { type Browser, chromium, errors, type Page } from 'playwright';

const { values: flags, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		laps: { type: 'string', default: '8' },
		edits: { type: 'string', default: '3' },
		page: { type: 'string', default: '/showcases/forms/basics/contact' },
		out: { type: 'string' },
	},
});

const PORT = 5391;
const QUIET_MS = 800;
const START_LIMIT_MS = 120_000;
const UPDATE_LIMIT_MS = 10_000;
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const EDITS = {
	'edit a component': {
		path: 'src/lib/components/composites/page-header/PageHeader.svelte',
		change: (text: string, mark: number) => text.replace('<header', `<header data-dev-loop="${mark}"`),
	},
	'edit a component’s module': {
		path: 'src/lib/components/primitives/typography/typography.ts',
		change: (text: string, mark: number) => `${text}\nObject.assign(globalThis, { devLoopMark: ${mark} });\n`,
	},
} as const;

const now = () => performance.timeOrigin + performance.now();
const checkouts = positionals.map((given) => {
	const [name = '', path = ''] = given.split('=');
	return { name, root: resolve(path) };
});
const samples: { lap: number; checkout: string; measure: string; value: number }[] = [];

const ANNOUNCE_HYDRATION = () => {
	const hydrated = () =>
		[...document.querySelectorAll('*')].some((element) =>
			Object.getOwnPropertySymbols(element).some((symbol) => symbol.description === 'events'),
		);
	const timer = setInterval(() => {
		if (!hydrated()) return;
		clearInterval(timer);
		console.debug('[dev-loop] hydrated');
	}, 10);
};

const MARK_SHOWN = (mark: number) =>
	document.querySelector(`[data-dev-loop="${mark}"]`) !== null || Reflect.get(globalThis, 'devLoopMark') === mark;

class Watcher {
	readonly page: Page;
	seen: { at: number; text: string }[] = [];
	requests: string[] = [];
	constructor(page: Page) {
		this.page = page;
		page.on('console', (message) => {
			const text = message.text();
			if (/^\[dev-loop\]|^\[vite\] hot updated:/.test(text)) this.seen.push({ at: now(), text });
		});
		page.on('request', (request) => this.requests.push(request.url()));
	}
	reset() {
		this.seen = [];
		this.requests = [];
	}
	async settled(): Promise<number> {
		const limit = now() + START_LIMIT_MS;
		while (now() < limit) {
			const last = this.seen.at(-1);
			if (last && now() - last.at > QUIET_MS) return last.at;
			await wait(20);
		}
		throw new Error('the page did not settle');
	}
}

async function start(root: string): Promise<{ server: ChildProcess; ready: number }> {
	const server = spawn('node', ['node_modules/vite/bin/vite.js', 'dev', '--port', String(PORT), '--strictPort'], {
		cwd: root,
		env: { ...process.env, CHOKIDAR_USEPOLLING: 'false', NO_COLOR: '1' },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	let log = '';
	const ready = new Promise<number>((done, fail) => {
		const read = (chunk: Buffer) => {
			log += chunk;
			if (/ready in/.test(log)) done(now());
		};
		server.stdout?.on('data', read);
		server.stderr?.on('data', read);
		server.once('exit', () => fail(new Error(`the dev server stopped:\n${log.slice(-2000)}`)));
	});
	return { server, ready: await ready };
}

async function measure(browser: Browser, lap: number, { name, root }: (typeof checkouts)[number]) {
	const record = (measured: string, value: number) =>
		samples.push({ lap, checkout: name, measure: measured, value: Math.round(value) });
	const started = now();
	const { server, ready } = await start(root);
	const context = await browser.newContext({ userAgent: BROWSER_UA });
	const page = await context.newPage();
	await page.addInitScript(ANNOUNCE_HYDRATION);
	const watcher = new Watcher(page);
	const address = `http://localhost:${PORT}${flags.page}`;
	console.error(`lap ${lap} ${name}`);
	try {
		record('start: server ready', ready - started);
		await page.goto(address, { waitUntil: 'commit', timeout: START_LIMIT_MS });
		record('start: first answer', now() - started);
		record('start: page works', (await watcher.settled()) - started);
		for (let turn = 0; turn < Number(flags.edits); turn++) {
			watcher.reset();
			const asked = now();
			await page.reload({ waitUntil: 'commit' });
			record('reload: page works', (await watcher.settled()) - asked);
		}
		record('reload: requests', watcher.requests.length);
		let mark = 0;
		for (const [measured, { path, change }] of Object.entries(EDITS)) {
			const file = join(root, path);
			const original = readFileSync(file, 'utf8');
			try {
				for (let turn = 0; turn < Number(flags.edits); turn++) {
					mark++;
					watcher.reset();
					const saved = now();
					writeFileSync(file, change(original, mark));
					const reached = await page
						.waitForFunction(MARK_SHOWN, mark, { polling: 10, timeout: UPDATE_LIMIT_MS })
						.then(now, (error: unknown) => {
							if (error instanceof errors.TimeoutError) return undefined;
							throw error;
						});
					record(`${measured}: updates missed`, reached ? 0 : 1);
					if (reached) record(`${measured}: update shown`, reached - saved);
					await wait(QUIET_MS);
					record(
						`${measured}: modules updated`,
						watcher.seen.filter(({ text }) => !text.endsWith('/__uno.css')).length,
					);
					record(`${measured}: requests`, watcher.requests.length);
				}
			} finally {
				writeFileSync(file, original);
			}
			await wait(QUIET_MS);
		}
	} finally {
		await context.close();
		server.kill('SIGTERM');
		if (server.exitCode === null) await once(server, 'exit');
	}
}

const median = (values: number[]) => {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

function print() {
	const [first] = checkouts;
	for (const [measured, group] of Map.groupBy(
		samples.filter((sample) => sample.lap > 0),
		(sample) => sample.measure,
	)) {
		const perLap = (name: string) =>
			[...Map.groupBy(group, (sample) => sample.lap)].map(([, lap]) =>
				median(lap.filter((sample) => sample.checkout === name).map((sample) => sample.value)),
			);
		const reference = perLap(first?.name ?? '');
		console.log(measured);
		for (const { name } of checkouts) {
			const own = perLap(name);
			const apart = own.map((value, lap) => value - (reference[lap] ?? 0));
			console.log(
				`  ${name.padEnd(8)} median ${median(own)}  range ${Math.min(...own)}–${Math.max(...own)}` +
					(name === first?.name ? '' : `  apart ${median(apart)} (${Math.min(...apart)}…${Math.max(...apart)})`),
			);
		}
	}
}

const browser = await chromium.launch(
	process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
		? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
		: undefined,
);
try {
	for (let lap = 0; lap <= Number(flags.laps); lap++) {
		for (let turn = 0; turn < checkouts.length; turn++) {
			const checkout = checkouts[(lap + turn) % checkouts.length];
			if (checkout) await measure(browser, lap, checkout);
		}
	}
} finally {
	await browser.close();
	if (flags.out) writeFileSync(flags.out, JSON.stringify(samples));
}
print();
