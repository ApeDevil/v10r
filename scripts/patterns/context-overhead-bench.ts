import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { briefFor, type ChangeTask, grade, type MeasuredRun, tasksIn } from './agent-context-bench.ts';
import {
	type AddedSource,
	type AttributedLine,
	type Attribution,
	attributeContext,
	tokenShares,
} from './context-attribution.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = join(REPO, 'pattern-library/bench/context-overhead');
const TREES = ['whole', 'without-copies'] as const;
const PROBES = 3;
const GRADERS = 4;

type Tree = (typeof TREES)[number];

interface TrialRun {
	run: string;
	task: string;
	set: MeasuredRun['set'] | 'empty';
	tree: Tree;
	repeat: number;
}

interface TrialResult extends TrialRun, Attribution {
	seconds: number;
	pass: boolean;
	failures: string[];
	outside: string[];
}

const { base, copies }: { base: string; copies: string[] } = JSON.parse(
	readFileSync(join(FIXTURES, 'copies.json'), 'utf8'),
);

function git(cwd: string, args: string[], input?: string): string {
	return execFileSync('git', args, { cwd, input, encoding: 'utf8', maxBuffer: 64_000_000 });
}

function copiesIn(tree: string): string[] {
	return git(tree, ['ls-files'])
		.split('\n')
		.filter((path) => copies.some((copy) => path.startsWith(copy)));
}

function hideCopies(tree: string): void {
	const hidden = copiesIn(tree);
	git(tree, ['update-index', '--skip-worktree', '--stdin'], hidden.join('\n'));
	for (const path of hidden) rmSync(join(tree, path));
}

function restoreCopies(tree: string): void {
	const hidden = copiesIn(tree);
	git(tree, ['update-index', '--no-skip-worktree', '--stdin'], hidden.join('\n'));
	git(tree, ['checkout-index', '--force', '--stdin'], hidden.join('\n'));
}

function prepare(folder: string): void {
	mkdirSync(folder, { recursive: true });
	const runs: TrialRun[] = [];
	const plan = [
		{ set: 'representative', file: 'tasks.json', repeats: 1 },
		{ set: 'held-out', file: 'holdout.json', repeats: 2 },
	] as const;
	for (const { set, file, repeats } of plan)
		for (let repeat = 1; repeat <= repeats; repeat++)
			for (const task of tasksIn(file).tasks)
				for (const tree of TREES) {
					const run = `c-${String(runs.length + 1).padStart(2, '0')}`;
					const path = join(folder, run);
					git(REPO, ['worktree', 'add', '-q', '--detach', path, base]);
					if (tree === 'without-copies') hideCopies(path);
					writeFileSync(`${path}.md`, briefFor(task, 'ordinary', path, ''));
					runs.push({ run, task: task.id, set, tree, repeat });
				}
	for (let repeat = 1; repeat <= PROBES; repeat++)
		runs.push({ run: `c-empty-${repeat}`, task: 'empty', set: 'empty', tree: 'whole', repeat });
	writeFileSync(join(folder, 'index.json'), JSON.stringify(runs, null, '\t'));
	console.log(`${runs.length} runs in ${folder}`);
}

async function gradeRun({ run, task, tree }: TrialRun, folder: string, tasks: Map<string, ChangeTask>) {
	const change = tasks.get(task);
	if (!change) return { pass: true, failures: [], outside: [] };
	const path = join(folder, run);
	if (tree === 'without-copies') restoreCopies(path);
	return grade(change, path);
}

async function score(folder: string, transcripts: string): Promise<void> {
	const tasks = new Map(
		[...tasksIn('tasks.json').tasks, ...tasksIn('holdout.json').tasks].map((task) => [task.id, task]),
	);
	const planned: TrialRun[] = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));
	const byRun = new Map<string, AttributedLine[]>();
	for (const name of readdirSync(transcripts).filter((file) => file.endsWith('.jsonl'))) {
		const text = readFileSync(join(transcripts, name), 'utf8').trim();
		const named = /\/(c-\d+)\.md` in full|probe (c-empty-\d+)\./.exec(text.split('\n', 3).join('\n'));
		if (named)
			byRun.set(
				named[1] ?? named[2],
				text.split('\n').map((line) => JSON.parse(line)),
			);
	}
	const results: TrialResult[] = [];
	const waiting = planned.filter(({ run }) => byRun.has(run));
	await Promise.all(
		Array.from({ length: GRADERS }, async () => {
			for (let run = waiting.shift(); run; run = waiting.shift()) {
				const lines = byRun.get(run.run) as AttributedLine[];
				const times = lines.flatMap(({ timestamp }) => (timestamp ? [Date.parse(timestamp)] : []));
				results.push({
					...run,
					seconds: Math.round((Math.max(...times) - Math.min(...times)) / 1000),
					...attributeContext(lines, join(folder, `${run.run}.md`), copies),
					...(await gradeRun(run, folder, tasks)),
				});
			}
		}),
	);
	results.sort((a, b) => a.run.localeCompare(b.run));
	writeFileSync(join(FIXTURES, 'results.json'), `${JSON.stringify({ runs: results })}\n`);
	report(results);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const rounded = (value: number) => Math.round(value).toLocaleString('en-US');

function resampledChange(pairs: [before: number, after: number][]): string {
	let seed = 7;
	const next = () => {
		seed = (seed * 16_807) % 2_147_483_647;
		return seed / 2_147_483_647;
	};
	const change = (sample: typeof pairs) =>
		(100 * mean(sample.map(([, after]) => after))) / mean(sample.map(([before]) => before)) - 100;
	const draws = Array.from({ length: 5_000 }, () =>
		change(pairs.map(() => pairs[Math.floor(next() * pairs.length)])),
	).sort((a, b) => a - b);
	return `${change(pairs).toFixed(1)} % (${draws[125].toFixed(1)} to ${draws[4_874].toFixed(1)})`;
}

const readMemory = ({ steps }: TrialResult) => steps.some(({ addedBytes }) => addedBytes.memoryPage);

const SOURCES: AddedSource[] = ['connectorGuides', 'memoryPage', 'repository', 'brief', 'otherTools', 'notices'];

function report(results: TrialResult[]): void {
	const empty = results.filter(({ set }) => set === 'empty');
	const worked = results.filter(({ set }) => set !== 'empty');
	console.log(`empty task: ${empty.map(({ startTokens }) => rounded(startTokens)).join(', ')} tokens`);
	const starts = worked.map(({ startTokens }) => startTokens);
	console.log(`first call with a task: ${rounded(Math.min(...starts))} to ${rounded(Math.max(...starts))} tokens`);
	console.log('start, bytes by source:', worked[0].startBytes);
	const measures = {
		repositoryBytes: (run: TrialResult) => run.steps.reduce((sum, step) => sum + (step.addedBytes.repository ?? 0), 0),
		repositoryTokens: (run: TrialResult) => tokenShares(run.steps).atTheEnd.added.repository ?? 0,
		copyBytes: (run: TrialResult) => run.copyBytes,
		endTokens: (run: TrialResult) => run.steps[run.steps.length - 1].contextTokens,
		endWithoutMemory: (run: TrialResult) =>
			run.steps[run.steps.length - 1].contextTokens - (tokenShares(run.steps).atTheEnd.added.memoryPage ?? 0),
		processed: (run: TrialResult) => run.steps.reduce((sum, step) => sum + step.contextTokens, 0),
		processedWithoutMemory: (run: TrialResult) =>
			run.steps.reduce((sum, step) => sum + step.contextTokens, 0) -
			(tokenShares(run.steps).resent.added.memoryPage ?? 0),
		turns: (run: TrialResult) => run.steps.length,
		seconds: (run: TrialResult) => run.seconds,
	};
	for (const set of ['representative', 'held-out'] as const) {
		for (const tree of TREES) {
			const group = worked.filter((run) => run.set === set && run.tree === tree);
			if (group.length === 0) continue;
			const cells = Object.entries(measures).map(([name, of]) => `${name} ${rounded(mean(group.map(of)))}`);
			console.log(
				`\n${set} ${tree}: ${group.filter(({ pass }) => pass).length}/${group.length} correct; ${group.filter(readMemory).length} read the memory page; ${cells.join('; ')}`,
			);
			for (const view of ['atTheEnd', 'resent'] as const) {
				const shares = group.map((run) => tokenShares(run.steps)[view]);
				const added = SOURCES.map(
					(source) => `${source} ${rounded(mean(shares.map((share) => share.added[source] ?? 0)))}`,
				);
				console.log(
					`  ${view}: start ${rounded(mean(shares.map(({ start }) => start)))}; written ${rounded(mean(shares.map(({ written }) => written)))}; ${added.join('; ')}`,
				);
			}
		}
		const ids = [...new Set(worked.filter((run) => run.set === set).map(({ task }) => task))];
		for (const [name, of] of Object.entries(measures)) {
			if (name === 'copyBytes') continue;
			const average = (task: string, tree: Tree) =>
				mean(worked.filter((run) => run.task === task && run.tree === tree).map(of));
			console.log(
				`  ${name}: ${resampledChange(ids.map((id) => [average(id, 'whole'), average(id, 'without-copies')]))}`,
			);
		}
	}
	for (const { run, task, tree, failures, readsCopies } of worked)
		if (failures.length > 0 || readsCopies) console.log(run, task, tree, readsCopies ? 'names a copy' : '', failures);
}

if (import.meta.main) {
	const [command, folder, transcripts] = process.argv.slice(2);
	if (command === 'prepare' && folder) prepare(resolve(folder));
	else if (command === 'score' && folder && transcripts) await score(resolve(folder), resolve(transcripts));
	else if (command === 'report') report(JSON.parse(readFileSync(join(FIXTURES, 'results.json'), 'utf8')).runs);
	else {
		console.error(
			'usage: bun scripts/patterns/context-overhead-bench.ts prepare <folder> | score <folder> <transcripts> | report',
		);
		process.exit(1);
	}
}
