import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { INCORRECT_BEHAVIORS, type IncorrectBehavior } from './incorrect-behaviors.ts';

const ROOT = resolve(import.meta.dir, '../../..');
const RUN_LIMIT_MS = 300_000;
const GENERATED = ['src/lib/paraglide', '.svelte-kit'];

interface Evidence {
	id: string;
	kind: string;
	path: string;
	tests?: string[];
	covers?: { invariant: string }[];
}

interface CitedTests {
	path: string;
	/** Title paths the evidence names; empty means the whole file. */
	titles: string[];
}

interface TestRun {
	passed: number;
	failed: { path: string; title: string; message: string }[];
	/** Files that did not load: the break produced no program, so nothing was tested. */
	broken: string[];
	timedOut: boolean;
	ms: number;
}

type Verdict = 'detected' | 'detected elsewhere' | 'survived' | 'invalid';

interface Observation {
	id: string;
	guarantee: string;
	verdict: Verdict;
	baseline: string;
	broken: string;
	restored: string;
	failing_cited: string[];
	failing_other: string[];
	tolerated?: string;
	first_message: string | null;
	ms: { baseline: number; broken: number; restored: number };
}

const option = (name: string) => {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
};

const registry = JSON.parse(readFileSync(join(ROOT, 'pattern-library/registry.json'), 'utf8')) as {
	patterns: { id: string; evidence?: Evidence[] }[];
};

function citedTests(guarantee: string): CitedTests[] {
	if (guarantee.startsWith('unrecorded:')) return [];
	const [record, invariant] = guarantee.split('#');
	const evidence = registry.patterns.find((pattern) => pattern.id === record)?.evidence ?? [];
	const cited = evidence.filter(
		(entry) =>
			(entry.kind === 'unit-test' || entry.kind === 'db-test') &&
			entry.path.startsWith('src/') &&
			(invariant === undefined || entry.covers?.some((cover) => cover.invariant === invariant)),
	);
	if (cited.length === 0) throw new Error(`${guarantee} cites no test this runner can run`);
	return cited.map(({ path, tests }) => ({ path, titles: tests ?? [] }));
}

function isCited(cited: readonly CitedTests[], path: string, title: string): boolean {
	return cited.some(
		(entry) =>
			entry.path === path &&
			(entry.titles.length === 0 || entry.titles.some((named) => title === named || title.startsWith(`${named} > `))),
	);
}

const sandboxes = new Set<string>();
const running = new Set<number>();

function stopEverything() {
	for (const pid of running) process.kill(-pid, 'SIGKILL');
	for (const sandbox of sandboxes) rmSync(sandbox, { recursive: true, force: true });
	process.exit(130);
}
process.on('SIGINT', stopEverything);
process.on('SIGTERM', stopEverything);

function createSandbox(): string {
	const sandbox = mkdtempSync(join(tmpdir(), 'test-sensitivity-'));
	sandboxes.add(sandbox);
	const files = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
		cwd: ROOT,
		maxBuffer: 1 << 28,
	});
	const copied = spawnSync('tar', ['-C', ROOT, '--null', '-T', '-', '-cf', join(sandbox, 'tree.tar')], {
		input: files.stdout,
	});
	if (copied.status !== 0) throw new Error(`copy failed: ${copied.stderr}`);
	spawnSync('tar', ['-C', sandbox, '-xf', join(sandbox, 'tree.tar')]);
	rmSync(join(sandbox, 'tree.tar'));
	for (const path of GENERATED) {
		if (existsSync(join(ROOT, path))) cpSync(join(ROOT, path), join(sandbox, path), { recursive: true });
	}
	symlinkSync(join(ROOT, 'node_modules'), join(sandbox, 'node_modules'));
	return sandbox;
}

function runTests(sandbox: string, selection: readonly string[]): Promise<TestRun> {
	const report = join(sandbox, 'report.json');
	rmSync(report, { force: true });
	const started = performance.now();
	return new Promise((done) => {
		const child = spawn(
			join(ROOT, 'node_modules/.bin/vitest'),
			[...selection, '--run', '--reporter=json', `--outputFile=${report}`],
			{ cwd: sandbox, stdio: 'ignore', detached: true },
		);
		if (child.pid) running.add(child.pid);
		let timedOut = false;
		const limit = setTimeout(() => {
			timedOut = true;
			if (child.pid) process.kill(-child.pid, 'SIGKILL');
		}, RUN_LIMIT_MS);
		child.on('close', () => {
			clearTimeout(limit);
			if (child.pid) running.delete(child.pid);
			const run: TestRun = {
				passed: 0,
				failed: [],
				broken: [],
				timedOut,
				ms: Math.round(performance.now() - started),
			};
			if (!existsSync(report)) {
				if (!timedOut) run.broken.push('no report');
				return done(run);
			}
			const files = JSON.parse(readFileSync(report, 'utf8')).testResults as {
				name: string;
				status: string;
				message: string;
				assertionResults: { ancestorTitles: string[]; title: string; status: string; failureMessages?: string[] }[];
			}[];
			for (const file of files) {
				const path = file.name.slice(sandbox.length + 1);
				if (file.status === 'failed' && !file.assertionResults.some((test) => test.status === 'failed')) {
					run.broken.push(`${path}: ${file.message.split('\n')[0]}`);
				}
				for (const test of file.assertionResults) {
					if (test.status === 'passed') run.passed++;
					if (test.status === 'failed') {
						const title = [...test.ancestorTitles, test.title].join(' > ');
						run.failed.push({ path, title, message: (test.failureMessages?.[0] ?? '').split('\n')[0].slice(0, 200) });
					}
				}
			}
			done(run);
		});
	});
}

const isExpected = (row: Observation) =>
	row.verdict.startsWith('detected') || (row.verdict === 'survived' && row.tolerated !== undefined);
const summary = (run: TestRun) =>
	run.timedOut
		? 'timed out'
		: `${run.passed} passed, ${run.failed.length} failed${run.broken.length > 0 ? `, ${run.broken.length} not loaded` : ''}`;
const isGreen = (run: TestRun) => run.passed > 0 && run.failed.length === 0 && run.broken.length === 0 && !run.timedOut;

async function observe(sandbox: string, behavior: IncorrectBehavior, wide: boolean): Promise<Observation> {
	const cited = citedTests(behavior.guarantee);
	const selection = wide
		? ['related', behavior.file, '--maxWorkers=3']
		: [...new Set([...cited.map(({ path }) => path), ...(behavior.uncitedTests ?? [])])];
	const path = join(sandbox, behavior.file);
	const original = readFileSync(path, 'utf8');
	const occurrences = original.split(behavior.from).length - 1;
	if (occurrences !== 1) throw new Error(`${behavior.id}: its code occurs ${occurrences} times in ${behavior.file}`);

	const baseline = await runTests(sandbox, selection);
	if (!isGreen(baseline)) throw new Error(`${behavior.id}: baseline is not green (${summary(baseline)})`);
	writeFileSync(
		path,
		original.replace(behavior.from, () => behavior.to),
	);
	const broken = await runTests(sandbox, selection).finally(() => writeFileSync(path, original));
	const restored = await runTests(sandbox, selection);
	if (!isGreen(restored)) throw new Error(`${behavior.id}: not green after restoring (${summary(restored)})`);

	const failingCited = broken.failed.filter((test) => isCited(cited, test.path, test.title));
	const failingOther = broken.failed.filter((test) => !isCited(cited, test.path, test.title));
	const verdict: Verdict =
		failingCited.length > 0
			? 'detected'
			: failingOther.length > 0
				? 'detected elsewhere'
				: broken.broken.length > 0 || broken.timedOut
					? 'invalid'
					: 'survived';
	return {
		id: behavior.id,
		guarantee: behavior.guarantee,
		verdict,
		baseline: summary(baseline),
		broken: summary(broken),
		restored: summary(restored),
		failing_cited: failingCited.map((test) => `${test.path}: ${test.title}`),
		failing_other: failingOther.map((test) => `${test.path}: ${test.title}`),
		...(behavior.tolerated && { tolerated: behavior.tolerated }),
		first_message: failingCited[0]?.message ?? failingOther[0]?.message ?? broken.broken[0] ?? null,
		ms: { baseline: baseline.ms, broken: broken.ms, restored: restored.ms },
	};
}

const only = option('only')?.split(',');
const wide = process.argv.includes('--wide');
const workers = Number(option('workers') ?? 2);
const queue = INCORRECT_BEHAVIORS.filter(
	({ id, guarantee }) => !only || only.some((prefix) => id.startsWith(prefix) || guarantee.startsWith(prefix)),
);
const observations = new Map<string, Observation>();
const problems: string[] = [];
const started = performance.now();
const pending = [...queue];

await Promise.all(
	Array.from({ length: Math.min(workers, queue.length) }, async () => {
		const sandbox = createSandbox();
		try {
			for (let behavior = pending.shift(); behavior; behavior = pending.shift()) {
				try {
					const observation = await observe(sandbox, behavior, wide);
					observations.set(behavior.id, observation);
					console.log(
						`${observation.verdict.padEnd(18)} ${behavior.id.padEnd(38)} ${observation.broken}  ${observation.ms.broken} ms`,
					);
				} catch (error) {
					problems.push(error instanceof Error ? error.message : String(error));
					console.error(`problem            ${problems.at(-1)}`);
				}
			}
		} finally {
			rmSync(sandbox, { recursive: true, force: true });
		}
	}),
);

const rows = queue.flatMap(({ id }) => observations.get(id) ?? []);
const count = (verdict: Verdict) => rows.filter((row) => row.verdict === verdict).length;
console.log(
	`\n${rows.length} behaviors: ${count('detected')} detected, ${count('detected elsewhere')} detected elsewhere, ` +
		`${count('survived')} survived, ${count('invalid')} invalid, ${problems.length} problems; ` +
		`${Math.round((performance.now() - started) / 1000)} s with ${workers} workers`,
);
const out = option('out');
if (out) {
	mkdirSync(resolve(out, '..'), { recursive: true });
	const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
	writeFileSync(
		out,
		`${JSON.stringify({ revision, scope: wide ? 'every test that imports the broken file' : 'the test files the registry cites, and the uncited ones the behavior names', workers, seconds: Math.round((performance.now() - started) / 1000), observations: rows }, null, '\t')}\n`,
	);
}
process.exitCode = problems.length > 0 || rows.some((row) => !isExpected(row)) ? 1 : 0;
