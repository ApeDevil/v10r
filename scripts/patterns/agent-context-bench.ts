import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contextFor } from './agent-context.ts';
import {
	measureTranscript,
	parseTranscript,
	type TranscriptLine,
	type TranscriptMeasures,
} from './agent-transcript.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = join(REPO, 'pattern-library/bench/agent-context');
const ARMS = ['ordinary', 'targeted', 'ranges'] as const;

const GRADERS = 4;

type Arm = (typeof ARMS)[number];

interface FileCheck {
	file: string;
	mustMatch?: string[];
	mustNotMatch?: string[];
}

export interface ChangeTask {
	id: string;
	kind: string;
	request: string;
	expectedFiles: string[];
	checks: FileCheck[];
	tests: string[];
}

interface PreparedRun {
	run: string;
	task: string;
	set: 'representative' | 'held-out';
	arm: Arm;
	repeat: number;
	contextBytes: number;
	contextMs: number;
}

export interface MeasuredRun extends PreparedRun, TranscriptMeasures {
	pass: boolean;
	failures: string[];
	outside: string[];
}

export function tasksIn(file: string): { base: string; tasks: ChangeTask[] } {
	return JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'));
}

const RANGES_ADVICE =
	'\nHow to look things up: search first (a search that lists matching lines with their numbers), then read only the line range you need, at most 80 lines at a time. Do not read whole files over 150 lines. Before finishing, run one search for other places that state the old behaviour.\n';

export function briefFor(task: ChangeTask, arm: Arm, tree: string, context: string): string {
	const common = `# Change request\n\nWork only inside ${tree}, a full copy of the repository. Every path you read, search or edit must be under it.\n\nThe maintainer asks:\n\n> ${task.request}\n\nMake the complete change, including anything the repository's tests, contracts, docs or languages need so that nothing it says becomes false. Do not run tests, builds, installs or git commands that change anything; they are run after you finish. Do not start other agents and do not read project memory. When done, answer with one short sentence of at most 15 words.\n`;
	if (arm === 'ranges') return common + RANGES_ADVICE;
	if (arm === 'ordinary') return common;
	return `${common}\nThese excerpts were picked from the repository by a script from the request text. They can be incomplete or beside the point. Start from them, and search or read (line ranges, not whole files) only for what they lack.\n\n${context}\n`;
}

function prepare(folder: string, repeat: number): void {
	mkdirSync(folder, { recursive: true });
	const runs: PreparedRun[] = [];
	for (const [set, file] of [
		['representative', 'tasks.json'],
		['held-out', 'holdout.json'],
	] as const) {
		const { base, tasks } = tasksIn(file);
		for (const task of tasks) {
			for (const arm of ARMS) {
				const run = `r${repeat}-${String(runs.length + 1).padStart(2, '0')}`;
				const tree = join(folder, run);
				execFileSync('git', ['worktree', 'add', '-q', '--detach', tree, base], { cwd: REPO });
				const started = performance.now();
				const context = arm === 'targeted' ? contextFor(tree, task.request) : '';
				const contextMs = Math.round(performance.now() - started);
				writeFileSync(join(folder, `${run}.md`), briefFor(task, arm, tree, context));
				runs.push({ run, task: task.id, set, arm, repeat, contextBytes: Buffer.byteLength(context), contextMs });
			}
		}
	}
	writeFileSync(join(folder, `index-${repeat}.json`), JSON.stringify(runs, null, '\t'));
	console.log(
		`${runs.length} briefs in ${folder}. Give each one to a fresh agent: "Read <brief> in full and carry it out."`,
	);
}

function testsPass(tests: string[], tree: string): Promise<boolean> {
	return new Promise((settle) => {
		const run = spawn('bunx', ['vitest', 'run', ...tests], { cwd: tree, stdio: 'ignore' });
		run.on('close', (status) => settle(status === 0));
		run.on('error', () => settle(false));
	});
}

export async function grade(
	task: ChangeTask,
	tree: string,
): Promise<Pick<MeasuredRun, 'pass' | 'failures' | 'outside'>> {
	const failures: string[] = [];
	for (const check of task.checks) {
		const path = join(tree, check.file);
		if (!existsSync(path)) {
			failures.push(`${check.file}: missing`);
			continue;
		}
		const text = readFileSync(path, 'utf8');
		for (const wanted of check.mustMatch ?? [])
			if (!new RegExp(wanted, 'm').test(text)) failures.push(`${check.file}: lacks ${wanted}`);
		for (const unwanted of check.mustNotMatch ?? [])
			if (new RegExp(unwanted, 'm').test(text)) failures.push(`${check.file}: still has ${unwanted}`);
	}
	const changed = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: tree, encoding: 'utf8' })
		.split('\n')
		.filter(Boolean)
		.map((line) => line.slice(3))
		.filter((path) => path !== 'node_modules');
	if (task.tests.length > 0) {
		if (!existsSync(join(tree, 'node_modules'))) symlinkSync(join(REPO, 'node_modules'), join(tree, 'node_modules'));
		for (const compiled of ['src/lib/paraglide', '.svelte-kit'])
			if (!existsSync(join(tree, compiled))) cpSync(join(REPO, compiled), join(tree, compiled), { recursive: true });
		if (!(await testsPass(task.tests, tree))) failures.push(`tests failed: ${task.tests.join(', ')}`);
	}
	return {
		pass: failures.length === 0,
		failures,
		outside: changed.filter((path) => !task.expectedFiles.includes(path)),
	};
}

const REPOSITORY_PATH =
	/(?:src|docs|scripts|messages|mcp|pattern-library|tests)\/[^\s"'|;*\\]+\.(?:ts|md|json|svelte|js|css)/g;

async function score(folder: string, transcripts: string): Promise<void> {
	const tasks = new Map(
		[...tasksIn('tasks.json').tasks, ...tasksIn('holdout.json').tasks].map((task) => [task.id, task]),
	);
	const prepared = readdirSync(folder)
		.filter((name) => /^index-\d+\.json$/.test(name))
		.flatMap((name): PreparedRun[] => JSON.parse(readFileSync(join(folder, name), 'utf8')));
	const byRun = new Map<string, TranscriptLine[]>();
	for (const name of readdirSync(transcripts).filter((file) => file.endsWith('.jsonl'))) {
		const text = readFileSync(join(transcripts, name), 'utf8').trim();
		const brief = /\/(r\d+-\d+)\.md in full/.exec(text.split('\n', 3).join('\n'));
		if (brief) byRun.set(brief[1], parseTranscript(text));
	}
	const measured: MeasuredRun[] = [];
	const waiting = prepared.filter((run) => byRun.has(run.run) && tasks.has(run.task));
	await Promise.all(
		Array.from({ length: GRADERS }, async () => {
			for (let run = waiting.shift(); run; run = waiting.shift()) {
				const lines = byRun.get(run.run) as TranscriptLine[];
				const task = tasks.get(run.task) as ChangeTask;
				measured.push({
					...run,
					...measureTranscript(lines, REPOSITORY_PATH),
					...(await grade(task, join(folder, run.run))),
				});
			}
		}),
	);
	measured.sort((a, b) => a.run.localeCompare(b.run));
	writeFileSync(join(FIXTURES, 'results.json'), `${JSON.stringify({ runs: measured }, null, '\t')}\n`);
	report(measured);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function report(runs: MeasuredRun[]): void {
	for (const set of ['representative', 'held-out'] as const) {
		for (const arm of ARMS) {
			const group = runs.filter((run) => run.set === set && run.arm === arm);
			if (group.length === 0) continue;
			const average = (of: (run: MeasuredRun) => number) => Math.round(mean(group.map(of)));
			console.log(
				`${set} ${arm}: ${group.filter((run) => run.pass).length}/${group.length} correct, ` +
					`${average((run) => run.repositoryBytes)} B from the repository, ${average((run) => run.filesOpened)} files, ` +
					`${average((run) => run.endTokens)} tokens at the end, ${average((run) => run.processedTokens)} processed, ` +
					`${average((run) => run.turns)} turns, ${average((run) => run.seconds)} s`,
			);
		}
	}
}

if (import.meta.main) {
	const [command, folder, option] = process.argv.slice(2);
	if (command === 'prepare' && folder) prepare(resolve(folder), Number(option ?? 1));
	else if (command === 'score' && folder && option) await score(resolve(folder), resolve(option));
	else if (command === 'report') report(JSON.parse(readFileSync(join(FIXTURES, 'results.json'), 'utf8')).runs);
	else {
		console.error(
			'usage: bun scripts/patterns/agent-context-bench.ts prepare <folder> [repeat] | score <folder> <transcripts> | report',
		);
		process.exit(1);
	}
}
