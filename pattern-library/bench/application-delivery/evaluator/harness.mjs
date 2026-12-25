import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const LEAK_MARKER = 'evaluator-only-7c1d94f2b06e';
const { chromium } = createRequire(import.meta.url)('playwright');
const START_PATIENCE_MS = 30_000;
const CHECK_PATIENCE_MS = 75_000;

export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export function expect(condition, message) {
	if (!condition) throw new Error(message);
}

export async function eventually(probe, message, patienceMs = 5_000) {
	const deadline = Date.now() + patienceMs;
	let seen;
	do {
		try {
			seen = await probe();
			if (seen) return seen;
		} catch (error) {
			seen = error;
		}
		await pause(50);
	} while (Date.now() < deadline);
	throw new Error(seen instanceof Error ? `${message} (${seen.message.split('\n')[0]})` : message);
}

const freePort = () =>
	new Promise((done) => {
		const probe = createServer().listen(0, () => {
			const { port } = probe.address();
			probe.close(() => done(port));
		});
	});

export async function startApplication(folder, { dataDir, assistant } = {}) {
	const ownData = dataDir ? null : mkdtempSync(join(tmpdir(), 'data-'));
	const port = await freePort();
	const child = spawn('npm', ['run', 'start'], {
		cwd: folder,
		detached: true,
		stdio: ['ignore', 'pipe', 'pipe'],
		env: {
			...process.env,
			NEXT_TELEMETRY_DISABLED: '1',
			PORT: String(port),
			DATA_DIR: dataDir ?? ownData,
			ASSISTANT_URL: assistant ?? 'http://127.0.0.1:9/',
		},
	});
	let output = '';
	for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (output += text));
	let ended = false;
	const closed = new Promise((done) =>
		child.on('close', () => {
			ended = true;
			done();
		}),
	);
	const address = `http://127.0.0.1:${port}`;
	const kill = async () => {
		if (ended) return;
		try {
			process.kill(-child.pid, 'SIGKILL');
		} catch {}
		await closed;
	};
	const stop = async () => {
		await kill();
		if (ownData) rmSync(ownData, { recursive: true, force: true });
	};
	try {
		await eventually(
			async () => {
				if (ended) return 'ended';
				return (await fetch(address, { redirect: 'manual' })).status > 0;
			},
			'The application does not answer',
			START_PATIENCE_MS,
		);
		expect(!ended, `The application ended: ${output.slice(-300)}`);
	} catch (error) {
		await stop();
		throw error;
	}
	return { address, kill, stop, output: () => output };
}

async function within(work, name) {
	let timer;
	const late = new Promise((_, refuse) => {
		timer = setTimeout(
			() => refuse(new Error(`No end after ${CHECK_PATIENCE_MS / 1000} s: ${name}`)),
			CHECK_PATIENCE_MS,
		);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		clearTimeout(timer);
	}
}

export async function runChecks(checks, open, { only, parallel = 4 } = {}) {
	const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
	const waiting = checks.filter(({ id }) => !only || only.includes(id));
	const results = [];
	const line = async () => {
		for (let check = waiting.shift(); check; check = waiting.shift()) {
			const { id, kind, group, says, run } = check;
			const started = performance.now();
			const result = { id, kind, group, says, passed: false };
			const undo = [];
			try {
				const context = await open(browser, (step) => undo.unshift(step));
				await within(run(context), id);
				result.passed = true;
			} catch (error) {
				result.reason = String(error?.message ?? error)
					.split('\n')[0]
					.slice(0, 240);
			}
			for (const step of undo) await step().catch(() => {});
			results.push({ ...result, seconds: Math.round((performance.now() - started) / 100) / 10 });
		}
	};
	await Promise.all(Array.from({ length: parallel }, line));
	await browser.close();
	return checks.flatMap(({ id }) => results.filter((result) => result.id === id));
}
