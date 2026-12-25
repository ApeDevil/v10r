/**
 * Compute location probe: the same picture filtered by plain JavaScript, by WebAssembly and by the browser's own
 * canvas filters, on the page and in a worker. Time and main-thread time per size, first use, replacing a
 * running job, and the memory left behind; every picture is compared with the reference byte by byte.
 *
 *   node --experimental-strip-types scripts/perf/compute-location-probe.ts [--runs 3] [--rounds 9] [--only warm,cold,stop,memory] [--write]
 *
 * It builds its own page and needs no server. `--write` replaces compute-location/results.json, part by part.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { type Browser, chromium, type Page } from 'playwright';
import { build } from 'vite';
import type { EngineName, FilterJob } from './compute-location/engines.ts';
import type { Place, Stop } from './compute-location/page.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const RUNS = Number(option('runs') ?? 3);
const ROUNDS = Number(option('rounds') ?? 9);
const ONLY = option('only')?.split(',') ?? ['warm', 'cold', 'stop', 'memory'];
const WARMUP = 3;
const SLOW_MS = 400;
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'scripts/perf/compute-location/results.json');

const SIDES = [64, 128, 256, 512, 1024, 2048];
const PICTURES = [
	{ name: 'grayscale', filter: 'grayscale', radius: 0 },
	{ name: 'blur 1', filter: 'blur', radius: 1 },
	{ name: 'blur 3', filter: 'blur', radius: 3 },
	{ name: 'blur 7', filter: 'blur', radius: 7 },
] as const;
type Arm = [Place, EngineName];
const armsFor = (filter: FilterJob['filter']): Arm[] => {
	const engines: EngineName[] =
		filter === 'blur'
			? ['js-direct', 'js-sliding', 'wasm-direct', 'wasm-sliding', 'wasm-sliding-simd']
			: ['js-direct', 'wasm-direct', 'wasm-sliding-simd'];
	const fast: EngineName = filter === 'blur' ? 'js-sliding' : 'js-direct';
	return [
		...engines.map((engine): Arm => ['main', engine]),
		...engines.map((engine): Arm => ['worker-copy', engine]),
		['worker-transfer', fast],
		['worker-transfer', 'wasm-sliding-simd'],
		['main', 'canvas-filter'],
	];
};
const jobOf = (picture: (typeof PICTURES)[number], side: number): FilterJob => ({
	filter: picture.filter,
	radius: picture.radius,
	width: side,
	height: side,
});

async function builtPage(): Promise<string> {
	const outDir = mkdtempSync(join(tmpdir(), 'compute-location-'));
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
			assetsInlineLimit: 0,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/compute-location/page.ts'),
				output: { entryFileNames: 'page.js' },
			},
		},
	});
	writeFileSync(
		join(outDir, 'index.html'),
		'<!doctype html><html lang="en"><title>Compute</title><body><script type="module" src="page.js"></script>',
	);
	return outDir;
}

const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.wasm': 'application/wasm',
};

async function served(dir: string) {
	const asked = new Map<string, number>();
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const file = path === '/' ? 'index.html' : path.slice(1);
		if (!existsSync(join(dir, file))) return response.writeHead(404).end();
		const body = readFileSync(join(dir, file));
		asked.set(file, gzipSync(body).length);
		response
			.writeHead(200, {
				'content-type': TYPES[extname(file)] ?? 'text/plain',
				'cross-origin-opener-policy': 'same-origin',
				'cross-origin-embedder-policy': 'require-corp',
				'cross-origin-resource-policy': 'same-origin',
			})
			.end(body);
	});
	await new Promise<void>((ready) => server.listen(0, ready));
	return {
		origin: `http://localhost:${(server.address() as AddressInfo).port}/`,
		asked,
		stop: () => server.close(),
	};
}

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const medianOf = (values: number[]) => sorted(values)[Math.floor((values.length - 1) / 2)];
const round = (value: number) => Math.round(value * 100) / 100;
const spread = (values: number[]) => ({
	median: round(medianOf(values)),
	min: round(Math.min(...values)),
	max: round(Math.max(...values)),
});

async function opened(browser: Browser, origin: string): Promise<Page> {
	const context = await browser.newContext();
	const page = await context.newPage();
	page.on('pageerror', (error) => {
		throw error;
	});
	await page.goto(origin);
	await page.waitForFunction(() => window.lab);
	return page;
}

const armName = ([place, engine]: Arm) => `${place} ${engine}`;

async function warm(browser: Browser, origin: string) {
	const cells = new Map<string, { ms: number[]; busy: number[]; off: { bytes: number; largest: number } }>();
	for (let run = 0; run < RUNS; run++) {
		for (const picture of PICTURES) {
			const page = await opened(browser, origin);
			const cdp = await page.context().newCDPSession(page);
			await cdp.send('Performance.enable');
			const taskMs = async () => {
				const { metrics } = await cdp.send('Performance.getMetrics');
				return (metrics.find(({ name }) => name === 'TaskDuration')?.value ?? 0) * 1000;
			};
			for (const side of SIDES) {
				const job = jobOf(picture, side);
				await page.evaluate((j) => window.lab.prepare(j), job);
				const overhead: number[] = [];
				for (let i = 0; i < 9; i++) {
					const before = await taskMs();
					await page.evaluate(() => window.lab.nothing());
					overhead.push((await taskMs()) - before);
				}
				const arms = armsFor(picture.filter);
				const slow = new Set<string>();
				for (const arm of arms) {
					const key = `${picture.name}|${side}|${armName(arm)}`;
					const off = await page.evaluate(([[p, e], j]) => window.lab.compared(p, e, j), [arm, job] as const);
					const known = cells.get(key);
					if (known && (known.off.bytes !== off.bytes || known.off.largest !== off.largest))
						throw new Error(`${key} is not the same picture twice`);
					if (!known) cells.set(key, { ms: [], busy: [], off });
				}
				for (let turn = 0; turn < WARMUP + ROUNDS; turn++) {
					for (let i = 0; i < arms.length; i++) {
						const arm = arms[(i + turn) % arms.length];
						const key = `${picture.name}|${side}|${armName(arm)}`;
						if (slow.has(key) && turn >= WARMUP + 3) continue;
						await page.evaluate((place) => window.lab.layOut(place), arm[0]);
						const before = await taskMs();
						const ms = await page.evaluate(([[p, e], j]) => window.lab.measured(p, e, j), [arm, job] as const);
						const busy = (await taskMs()) - before - medianOf(overhead);
						if (ms > SLOW_MS) slow.add(key);
						if (turn < WARMUP) continue;
						cells.get(key)?.ms.push(ms);
						cells.get(key)?.busy.push(Math.max(0, busy));
					}
				}
			}
			await page.context().close();
			console.error(`warm: run ${run + 1}, ${picture.name}`);
		}
	}
	return [...cells].map(([key, { ms, busy, off }]) => {
		const [picture, side, arm] = key.split('|');
		return { picture, side: Number(side), arm, ms: spread(ms), busy: spread(busy), off };
	});
}

const COLD_ARMS: Arm[] = [
	['main', 'js-direct'],
	['main', 'js-sliding'],
	['main', 'wasm-direct'],
	['main', 'wasm-sliding-simd'],
	['worker-copy', 'js-sliding'],
	['worker-copy', 'wasm-direct'],
	['worker-copy', 'wasm-sliding-simd'],
];

async function cold(browser: Browser, origin: string, asked: Map<string, number>) {
	const rows = [];
	for (const side of [64, 512, 1024]) {
		const job = jobOf(PICTURES[2], side);
		const samples = new Map<string, { first: number[]; second: number[]; files: number; bytes: number }>();
		for (let turn = 0; turn < ROUNDS; turn++)
			for (let i = 0; i < COLD_ARMS.length; i++) {
				const arm = COLD_ARMS[(i + turn) % COLD_ARMS.length];
				const page = await opened(browser, origin);
				await page.evaluate((j) => window.lab.paint(j), job);
				asked.clear();
				const first = await page.evaluate(([[p, e], j]) => window.lab.measured(p, e, j), [arm, job] as const);
				const files = asked.size;
				const bytes = [...asked.values()].reduce((sum, size) => sum + size, 0);
				const second = await page.evaluate(([[p, e], j]) => window.lab.measured(p, e, j), [arm, job] as const);
				await page.context().close();
				const known = samples.get(armName(arm)) ?? { first: [], second: [], files, bytes };
				known.first.push(first);
				known.second.push(second);
				samples.set(armName(arm), known);
			}
		for (const [arm, { first, second, files, bytes }] of samples)
			rows.push({ side, arm, first: spread(first), second: spread(second), files, gzipBytes: bytes });
		console.error(`cold: ${side}`);
	}
	return rows;
}

const STOPS: [Stop, EngineName][] = [
	['main-whole', 'js-direct'],
	['main-whole', 'js-sliding'],
	['main-bands', 'js-sliding'],
	['worker-queue', 'js-direct'],
	['worker-queue', 'wasm-direct'],
	['worker-queue', 'js-sliding'],
	['main-whole', 'wasm-sliding-simd'],
	['worker-queue', 'wasm-sliding-simd'],
	['worker-terminate', 'wasm-sliding-simd'],
	['worker-terminate', 'js-direct'],
	['worker-terminate', 'wasm-direct'],
	['worker-terminate', 'js-sliding'],
	['worker-bands', 'js-sliding'],
];

async function stop(browser: Browser, origin: string) {
	const after = 10;
	const rows = [];
	for (const [picture, side] of [
		[PICTURES[3], 1024],
		[PICTURES[3], 4096],
	] as const) {
		const job = jobOf(picture, side);
		for (const [way, engine] of STOPS) {
			if (side === 4096 && engine.endsWith('direct')) continue;
			const page = await opened(browser, origin);
			await page.evaluate(([j, e]) => window.lab.prepare(j, e), [
				job,
				side === 4096 ? 'js-sliding' : 'js-direct',
			] as const);
			const place: Place = way.startsWith('main') ? 'main' : 'worker-copy';
			for (let i = 0; i < 3; i++)
				await page.evaluate(([p, e, j]) => window.lab.measured(p, e, j), [place, engine, job] as const);
			const noticed: number[] = [];
			const answered: number[] = [];
			for (let i = 0; i < ROUNDS; i++) {
				const seen = await page.evaluate(([w, e, j, a]) => window.lab.superseded(w, e, j, a), [
					way,
					engine,
					job,
					after,
				] as const);
				if (seen.wrong) throw new Error(`${way} ${engine}: ${seen.wrong} wrong bytes`);
				noticed.push(seen.noticedMs);
				answered.push(seen.answeredMs);
			}
			await page.context().close();
			rows.push({ side, way, engine, noticed: spread(noticed), answered: spread(answered) });
		}
		console.error(`stop: ${side}`);
	}
	return rows;
}

/** One measurement waits up to 20 seconds for a collection, and none is timed, so the pages wait together. */
async function memory(browser: Browser, origin: string) {
	const side = 1024;
	const job = jobOf(PICTURES[2], side);
	const visit = async (arm: Arm) => {
		const page = await opened(browser, origin);
		const measured = () => page.evaluate(() => window.lab.memory());
		const idle = await measured();
		await page.evaluate((j) => window.lab.paint(j), job);
		for (let i = 0; i < 5; i++) await page.evaluate(([[p, e], j]) => window.lab.measured(p, e, j), [arm, job] as const);
		await page.evaluate(() => window.lab.dropPictures());
		const used = await measured();
		await page.evaluate(() => window.lab.stopWorker());
		const stopped = await measured();
		await page.context().close();
		return {
			pageKb: (used.page - idle.page) / 1024,
			workerKb: used.worker / 1024,
			wasmKb: used.wasm / 1024,
			afterStopKb: (stopped.page + stopped.worker - idle.page) / 1024,
			wasmAfterStopKb: stopped.wasm / 1024,
		};
	};
	return Promise.all(
		COLD_ARMS.map(async (arm) => {
			const visits = await Promise.all(Array.from({ length: RUNS }, () => visit(arm)));
			const of = (part: keyof (typeof visits)[number]) => spread(visits.map((seen) => seen[part]));
			return {
				side,
				arm: armName(arm),
				pictureKb: (side * side * 4) / 1024,
				pageKb: of('pageKb'),
				workerKb: of('workerKb'),
				wasmKb: of('wasmKb'),
				afterStopKb: of('afterStopKb'),
				wasmAfterStopKb: of('wasmAfterStopKb'),
			};
		}),
	);
}

const dir = await builtPage();
const server = await served(dir);
const browser = await chromium.launch({ executablePath: CHROMIUM });
try {
	const measured = {
		environment: {
			revision: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(),
			browser: browser.version(),
			cpu: `${cpus().length} x ${cpus()[0].model}`,
			runs: RUNS,
			rounds: ROUNDS,
		},
		...(ONLY.includes('warm') && { warm: await warm(browser, server.origin) }),
		...(ONLY.includes('cold') && { cold: await cold(browser, server.origin, server.asked) }),
		...(ONLY.includes('stop') && { stop: await stop(browser, server.origin) }),
		...(ONLY.includes('memory') && { memory: await memory(browser, server.origin) }),
	};
	if (args.includes('--write')) {
		const before = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
		writeFileSync(RESULTS, `${JSON.stringify({ ...before, ...measured }, null, '\t')}\n`);
	} else console.log(JSON.stringify(measured));
} finally {
	await browser.close();
	server.stop();
	rmSync(dir, { recursive: true, force: true });
}
