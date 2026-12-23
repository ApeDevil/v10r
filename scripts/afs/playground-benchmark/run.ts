import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { cpus, loadavg, platform, release, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { type BrowserContext, type CDPSession, chromium } from 'playwright';
import { type SupplyEvent, validateSupplyEvent } from '../../../src/lib/desk/supply-log.ts';
import { IDLE_RECORDER, type IdleReading } from './idle-recorder.ts';
import {
	closeBeforeArrival,
	type DeskTask,
	deskTask,
	failureTask,
	offlineUnloadedTask,
	rapidSwitchTask,
	restoredStateTask,
	shellReady,
	staleBuildTask,
	supplyLog,
} from './task-script.ts';
import type {
	ArmName,
	IdleLength,
	ProbeEnvironment,
	ProtocolCacheCondition,
	ProtocolProfile,
	RecordedRequest,
	ScriptRun,
	TrialLine,
	VariantName,
} from './trial-line.ts';
import { localOrigin } from './trial-line.ts';

const CHROMIUM = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
const LAUNCH = {
	executablePath: CHROMIUM,
	args: ['--disable-component-update', '--disable-background-networking'],
};
const PHONE_UA =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const IDLE_MS: Record<IdleLength, { S1: number; S8: number; S10: number }> = {
	full: { S1: 10_000, S8: 10_000, S10: 30_000 },
	short: { S1: 500, S8: 1000, S10: 1000 },
};
const N1 = { latency: 150, downloadThroughput: (1.6 * 1e6) / 8, uploadThroughput: (0.75 * 1e6) / 8, cpu: 4 };

function argument(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

const origin = localOrigin(argument('origin') ?? 'http://localhost:4180');
const suite = argument('suite') ?? 'head';
const out = argument('out') ?? `scripts/afs/playground-benchmark/results/raw/${suite}.jsonl`;
const seed = Number(argument('seed') ?? 368);
const trials = Number(argument('trials') ?? 15);
const profiles = (argument('profiles') ?? 'N0').split(',') as ProtocolProfile[];
const viewports = (argument('viewports') ?? '1440x900,390x844').split(',');
const sha = argument('sha') ?? execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim();

function mulberry(start: number) {
	let state = start >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function shuffled<T>(items: T[], random: () => number): T[] {
	const order = [...items];
	for (let i = order.length - 1; i > 0; i -= 1) {
		const j = Math.floor(random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	return order;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function calmMachine(): Promise<number> {
	const bound = cpus().length / 2;
	for (let waited = 0; loadavg()[0] > bound && waited < 600; waited += 5) await sleep(5000);
	return loadavg()[0];
}

function kindOf(type: string): string {
	if (type === 'document') return 'document';
	if (type === 'script') return 'script';
	if (type === 'stylesheet') return 'style';
	if (type === 'font') return 'font';
	if (type === 'image') return 'image';
	return type === 'fetch' || type === 'xhr' ? 'data' : 'other';
}

interface NetworkRecord {
	requests: RecordedRequest[];
	window: string;
	foreign: string[];
}

async function recordNetwork(cdp: CDPSession): Promise<NetworkRecord> {
	const record: NetworkRecord = { requests: [], window: 'startup', foreign: [] };
	const open = new Map<string, RecordedRequest>();
	await cdp.send('Network.enable');
	cdp.on('Network.requestWillBeSent', (event) => {
		const url = event.request.url;
		if (url.startsWith('data:') || url.startsWith('blob:')) return;
		if (!url.startsWith(origin)) record.foreign.push(url);
		const request: RecordedRequest = {
			path: url.replace(origin, ''),
			kind: kindOf((event.type ?? 'Other').toLowerCase()),
			window: record.window,
			status: 0,
			wireBytes: 0,
			bodyBytes: 0,
			disposition: 'pending',
			cacheControl: '',
		};
		open.set(event.requestId, request);
		record.requests.push(request);
	});
	cdp.on('Network.requestServedFromCache', (event) => {
		const request = open.get(event.requestId);
		if (request) request.disposition = 'memory-cache';
	});
	cdp.on('Network.responseReceived', (event) => {
		const request = open.get(event.requestId);
		if (!request) return;
		const response = event.response;
		request.status = response.status;
		request.cacheControl = String(response.headers['cache-control'] ?? response.headers['Cache-Control'] ?? '');
		if (request.disposition === 'memory-cache') return;
		request.disposition = response.fromServiceWorker
			? 'service-worker'
			: response.fromDiskCache
				? 'disk-cache'
				: response.fromPrefetchCache
					? 'prefetch-cache'
					: response.status === 304
						? 'revalidated'
						: 'network';
	});
	cdp.on('Network.dataReceived', (event) => {
		const request = open.get(event.requestId);
		if (request) request.bodyBytes += event.dataLength;
	});
	cdp.on('Network.loadingFinished', (event) => {
		const request = open.get(event.requestId);
		if (request) request.wireBytes = event.encodedDataLength;
	});
	cdp.on('Network.loadingFailed', (event) => {
		const request = open.get(event.requestId);
		if (request) request.disposition = `failed:${event.errorText}`;
	});
	return record;
}

async function metrics(cdp: CDPSession): Promise<Record<string, number>> {
	const { metrics: list } = await cdp.send('Performance.getMetrics');
	return Object.fromEntries(list.map((entry) => [entry.name, entry.value]));
}

async function serverCounters(): Promise<{ files: number; functions: number } | null> {
	try {
		const stats = (await (await fetch(`${origin}/__build-output/stats`)).json()) as Record<string, unknown>;
		const count = (key: string) => {
			const value = stats[key];
			return typeof value === 'number' ? value : Number((value as { requests?: number } | undefined)?.requests ?? 0);
		};
		return { files: count('file'), functions: count('function') };
	} catch {
		return null;
	}
}

interface Rig {
	variant: VariantName;
	viewport: string;
	profile: ProtocolProfile;
	idle: IdleLength;
	recorder: boolean;
	inspector: boolean;
}

async function newPage(context: BrowserContext, rig: Rig) {
	if (rig.recorder) await context.addInitScript(IDLE_RECORDER);
	if (rig.inspector) {
		await context.addInitScript((key) => {
			try {
				sessionStorage.setItem(key, '1');
			} catch {}
		}, `afs-playground:${rig.variant}:inspector-open`);
	}
	const page = context.pages()[0] ?? (await context.newPage());
	const cdp = await context.newCDPSession(page);
	await cdp.send('Performance.enable');
	const network = await recordNetwork(cdp);
	const consoleErrors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300));
	});
	page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message.slice(0, 300)}`));
	const workerRequests: string[] = [];
	context.on('request', (request) => {
		if (request.serviceWorker()) workerRequests.push(request.url().replace(origin, ''));
	});
	if (rig.profile === 'N1') await throttle(cdp, true);
	return { page, cdp, network, consoleErrors, workerRequests };
}

async function throttle(cdp: CDPSession, on: boolean) {
	await cdp.send('Network.emulateNetworkConditions', {
		offline: false,
		latency: on ? N1.latency : 0,
		downloadThroughput: on ? N1.downloadThroughput : -1,
		uploadThroughput: on ? N1.uploadThroughput : -1,
	});
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: on ? N1.cpu : 1 });
}

function contextOptions(viewport: string) {
	const [width, height] = viewport.split('x').map(Number);
	const phone = width < 600;
	return {
		viewport: { width, height },
		userAgent: phone ? PHONE_UA : DESKTOP_UA,
		hasTouch: phone,
		isMobile: phone,
	};
}

type Stage = Awaited<ReturnType<typeof newPage>>;

async function scriptRun(stage: Stage, rig: Rig, condition: ProtocolCacheCondition, navigate: 'goto' | 'reload') {
	const { page, cdp, network, consoleErrors, workerRequests } = stage;
	network.requests.length = 0;
	network.foreign.length = 0;
	network.window = 'startup';
	consoleErrors.length = 0;
	workerRequests.length = 0;
	const idle = IDLE_MS[rig.idle];
	const task: DeskTask = {
		page,
		url: `${origin}/showcases/supply/desk/${rig.variant}`,
		navigate,
		mark: (window) => {
			network.window = window;
		},
		metrics: () => metrics(cdp),
		idleReading: rig.recorder
			? () => page.evaluate(() => (globalThis as unknown as { __afsIdle: { read(): IdleReading } }).__afsIdle.read())
			: null,
		captureStacks: rig.recorder
			? (on) =>
					page.evaluate((capture) => {
						(globalThis as unknown as { __afsIdle: { capture: boolean } }).__afsIdle.capture = capture;
					}, on)
			: null,
		idleMs: idle,
		server: serverCounters,
		heap: rig.idle === 'full' ? () => heapAfterCollection(cdp) : null,
	};
	const result = await deskTask(task);
	const log = await supplyLog(page);
	const problems: string[] = [...result.problems];
	if (network.foreign.length > 0) problems.push(`X1 foreign request: ${network.foreign[0]}`);
	const invalid = log.flatMap((event) => validateSupplyEvent(event).map((p) => `${event.seq} ${event.type}: ${p}`));
	if (invalid.length > 0) problems.push(`X2 invalid event: ${invalid[0]}`);
	if (consoleErrors.length > 0) problems.push(`X4 console error: ${consoleErrors[0]}`);
	const run: ScriptRun = {
		condition,
		...result.record,
		requests: network.requests.map((request) => ({ ...request })),
		workerRequests: [...workerRequests],
		supplyCode: codeSettles(log),
		events: log.length,
		problems,
	};
	return run;
}

function codeSettles(log: SupplyEvent[]) {
	return log
		.filter((event) => event.type === 'code-settled')
		.map((event) => ({
			unit: event.unit.id,
			cache: String(event.detail.cache),
			bytes: (event.detail.bytes as { transfer: number; encoded: number } | null) ?? null,
		}));
}

async function heapAfterCollection(cdp: CDPSession): Promise<number> {
	await cdp.send('HeapProfiler.collectGarbage');
	return (await metrics(cdp)).JSHeapUsedSize / 1024;
}

const SCENARIO_PORT = 4182;
const scenarioOrigin = `http://localhost:${SCENARIO_PORT}`;

async function serveBuild(directory: string): Promise<ChildProcess> {
	const server = spawn(
		'node',
		['--experimental-strip-types', resolve('scripts/perf/serve-build-output.ts'), '--port', String(SCENARIO_PORT)],
		{ cwd: directory, env: { ...process.env, VERCEL: '1', VERCEL_ENV: 'production' }, stdio: 'ignore' },
	);
	for (let tries = 0; tries < 100; tries += 1) {
		await sleep(100);
		if (
			await fetch(`${scenarioOrigin}/__build-output/stats`).then(
				(r) => r.ok,
				() => false,
			)
		)
			return server;
	}
	throw new Error(`no server from ${directory}`);
}

async function stopServing(server: ChildProcess) {
	if (server.exitCode !== null || server.signalCode !== null) return;
	const gone = new Promise((done) => server.once('exit', done));
	server.kill('SIGKILL');
	await gone;
	await sleep(200);
}

let environment: ProbeEnvironment;
const done = new Set<string>();

function write(line: Omit<TrialLine, 'environment' | 'suite'>) {
	appendFileSync(out, `${JSON.stringify({ suite, environment, ...line })}\n`);
}

const keyOf = (arm: string, profile: string, viewport: string, trial: number, group: string) =>
	[group, arm, profile, viewport, trial].join('|');

function variantOf(arm: ArmName): VariantName {
	return arm.startsWith('A') ? 'adaptive' : 'eager';
}

async function sessionPair(arm: ArmName, rig: Rig, trial: number, order: number, group: string) {
	const loadStart = await calmMachine();
	const browser = await chromium.launch(LAUNCH);
	const context = await browser.newContext(contextOptions(rig.viewport));
	const runs: ScriptRun[] = [];
	let fault: string | null = null;
	try {
		const stage = await newPage(context, rig);
		runs.push(await scriptRun(stage, rig, 'C0', 'goto'));
		if (group === 'session') runs.push(await scriptRun(stage, rig, 'C1', 'reload'));
	} catch (error) {
		fault = String(error).slice(0, 400);
	}
	await browser.close();
	write({
		group,
		arm,
		profile: rig.profile,
		viewport: rig.viewport,
		trial,
		order,
		loadStart,
		loadEnd: loadavg()[0],
		rig,
		runs,
		fault,
	});
}

async function returnVisit(arm: ArmName, rig: Rig, trial: number, order: number) {
	const loadStart = await calmMachine();
	const directory = mkdtempSync(join(tmpdir(), 'afs-profile-'));
	const runs: ScriptRun[] = [];
	let fault: string | null = null;
	try {
		const launch = () => chromium.launchPersistentContext(directory, { ...LAUNCH, ...contextOptions(rig.viewport) });
		let context = await launch();
		const prime = await newPage(context, { ...rig, profile: 'N0' });
		runs.push(await scriptRun(prime, { ...rig, profile: 'N0', idle: 'short' }, 'C2-prime', 'goto'));
		await context.close();
		context = await launch();
		runs.push(await scriptRun(await newPage(context, rig), rig, 'C2', 'goto'));
		await context.close();
	} catch (error) {
		fault = String(error).slice(0, 400);
	}
	rmSync(directory, { recursive: true, force: true });
	write({
		group: 'return',
		arm,
		profile: rig.profile,
		viewport: rig.viewport,
		trial,
		order,
		loadStart,
		loadEnd: loadavg()[0],
		rig,
		runs,
		fault,
	});
}

async function scenario(
	name: string,
	arm: ArmName,
	rig: Rig,
	trial: number,
	body: (stage: Stage, context: BrowserContext, relaunch: () => Promise<Stage>) => Promise<Record<string, unknown>>,
	persistent: boolean,
) {
	const loadStart = await calmMachine();
	const directory = persistent ? mkdtempSync(join(tmpdir(), 'afs-profile-')) : null;
	let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
	let context: BrowserContext | undefined;
	const open = async () => {
		let opened: BrowserContext;
		if (directory) {
			opened = await chromium.launchPersistentContext(directory, {
				...LAUNCH,
				...contextOptions(rig.viewport),
			});
		} else {
			browser = await chromium.launch(LAUNCH);
			opened = await browser.newContext(contextOptions(rig.viewport));
		}
		context = opened;
		return { stage: await newPage(opened, rig), opened };
	};
	let outcome: Record<string, unknown> = {};
	let fault: string | null = null;
	try {
		const { stage, opened } = await open();
		outcome = await body(stage, opened, async () => {
			await context?.close();
			return (await open()).stage;
		});
	} catch (error) {
		fault = String(error).slice(0, 600);
	}
	await context?.close().catch(() => {});
	await (browser as { close(): Promise<void> } | null)?.close().catch(() => {});
	if (directory) rmSync(directory, { recursive: true, force: true });
	write({
		group: name,
		arm,
		profile: rig.profile,
		viewport: rig.viewport,
		trial,
		order: 0,
		loadStart,
		loadEnd: loadavg()[0],
		rig,
		runs: [],
		outcome,
		fault,
	});
}

function baseRig(arm: ArmName, viewport: string, profile: ProtocolProfile, extra: Partial<Rig> = {}): Rig {
	return { variant: variantOf(arm), viewport, profile, idle: 'short', recorder: false, inspector: false, ...extra };
}

async function eachTrial(
	group: string,
	arms: string[],
	profile: ProtocolProfile,
	viewport: string,
	count: number,
	run: (arm: ArmName, trial: number, order: number, mode: string) => Promise<void>,
) {
	const random = mulberry(seed + group.length * 97 + viewport.length * 13 + (profile === 'N1' ? 7 : 0));
	const plan = shuffled(
		arms.flatMap((arm) => Array.from({ length: count }, (_, index) => ({ arm, trial: index + 1 }))),
		random,
	);
	for (const [order, { arm: planned, trial }] of plan.entries()) {
		const [arm, mode = group] = planned.split('|') as [ArmName, string?];
		if (done.has(keyOf(arm, profile, viewport, trial, mode))) continue;
		await run(arm, trial, order + 1, mode);
		process.stderr.write(`${mode} ${profile} ${viewport} ${arm} #${trial} (${order + 1}/${plan.length})\n`);
	}
}

async function main() {
	mkdirSync(dirname(out), { recursive: true });
	if (existsSync(out)) {
		for (const line of readFileSync(out, 'utf-8').split('\n').filter(Boolean)) {
			const row = JSON.parse(line) as TrialLine;
			const valid = (row.runs ?? []).every((run) => run.problems.length === 0);
			if (!row.fault && valid) done.add(keyOf(row.arm, row.profile, row.viewport, row.trial, row.group));
		}
	}
	const probe = await chromium.launch(LAUNCH);
	environment = {
		sha,
		chromium: probe.version(),
		playwright: JSON.parse(readFileSync('node_modules/playwright/package.json', 'utf-8')).version,
		runtime: `bun ${process.versions.bun ?? ''} / node ${process.versions.node}`,
		os: `${platform()} ${release()}`,
		cpu: cpus()[0]?.model ?? 'unknown',
		cores: cpus().length,
		seed,
		nodeEnv: 'production build',
	};
	const warm = await probe.newPage();
	await warm.goto(`${origin}/showcases/supply/desk/eager`);
	await shellReady(warm);
	await probe.close();

	for (const profile of profiles)
		for (const viewport of viewports) {
			if (suite === 'head') {
				await eachTrial('session', ['E', 'E2', 'A'], profile, viewport, trials, (arm, trial, order) =>
					sessionPair(arm, baseRig(arm, viewport, profile), trial, order, 'session'),
				);
				await eachTrial('return', ['E', 'A'], profile, viewport, trials, (arm, trial, order) =>
					returnVisit(arm, baseRig(arm, viewport, profile), trial, order),
				);
			}
			if (suite === 'full') {
				const MODES: Record<string, Partial<Rig>> = {
					'full-head': {},
					'full-recorder': { recorder: true },
					'full-inspector': { inspector: true },
				};
				await eachTrial(
					'full',
					[
						'E|full-head',
						'E2|full-head',
						'A|full-head',
						'E|full-recorder',
						'A|full-recorder',
						'E|full-inspector',
						'A|full-inspector',
					],
					profile,
					viewport,
					trials,
					(arm, trial, order, mode) =>
						sessionPair(arm, baseRig(arm, viewport, profile, { idle: 'full', ...MODES[mode] }), trial, order, mode),
				);
			}
			if (suite === 'scenarios') {
				for (const arm of ['E', 'A'] as ArmName[])
					for (let trial = 1; trial <= trials; trial += 1) {
						const rig = baseRig(arm, viewport, profile);
						const url = `${origin}/showcases/supply/desk/${rig.variant}`;
						const skip = (group: string) => done.has(keyOf(arm, profile, viewport, trial, group));
						if (!skip('failure'))
							await scenario('failure', arm, rig, trial, (stage) => failureTask(stage.page, url, stage.network), false);
						if (!skip('rapid-switch'))
							await scenario(
								'rapid-switch',
								arm,
								rig,
								trial,
								(stage) => rapidSwitchTask(stage.page, url, stage.network),
								false,
							);
						if (!skip('close-before-arrival'))
							await scenario(
								'close-before-arrival',
								arm,
								rig,
								trial,
								(stage) => closeBeforeArrival(stage.page, url),
								false,
							);
						if (!skip('restored-state'))
							await scenario(
								'restored-state',
								arm,
								rig,
								trial,
								(stage, _context, relaunch) => restoredStateTask(stage.page, url, relaunch),
								true,
							);
						const build = argument('build');
						const newBuild = argument('new-build');
						const own = `${scenarioOrigin}/showcases/supply/desk/${rig.variant}`;
						if (build && !skip('offline')) {
							const server = await serveBuild(build);
							await scenario(
								'offline',
								arm,
								rig,
								trial,
								(stage, _context, relaunch) =>
									offlineUnloadedTask(stage.page, own, relaunch, () => stopServing(server)),
								true,
							);
							await stopServing(server);
						}
						if (build && newBuild && !skip('stale-build')) {
							let server = await serveBuild(build);
							await scenario(
								'stale-build',
								arm,
								rig,
								trial,
								(stage) =>
									staleBuildTask(stage.page, own, async () => {
										await stopServing(server);
										server = await serveBuild(newBuild);
									}),
								true,
							);
							await stopServing(server);
						}
						process.stderr.write(`scenarios ${profile} ${viewport} ${arm} #${trial}\n`);
					}
			}
		}
}

await main();
