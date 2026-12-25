import { spawn, spawnSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	finalText,
	measureTranscript,
	parseTranscript,
	type TranscriptLine,
	type TranscriptMeasures,
	toolInputs,
} from './agent-transcript.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BENCH = join(REPO, 'pattern-library/bench/implementation-accuracy');
const LIBRARY_KIT = join(REPO, 'pattern-library/review/data-adoption/kit');
const ARMS = ['alone', 'library'] as const;
const GRADINGS = 3;
const RESAMPLES = 10_000;
const WORKERS = 3;

type Arm = (typeof ARMS)[number];
type FileTexts = Record<string, string>;

interface PlantedFault {
	name: string;
	file: string;
	find: string;
	replace: string;
}

export interface ConsumerTask {
	id: string;
	group: string;
	record: string;
	request: string;
	expected: string[];
	allowed: string[];
	decoys: Decoy[];
	project: FileTexts;
	solution: FileTexts;
	faults: PlantedFault[];
	check: string;
}

interface Decoy {
	file: string;
	text: string;
}

export interface CheckResult {
	name: string;
	kind: 'stated' | 'implied';
	passed: boolean;
	reason?: string;
}

interface TrialRun {
	run: string;
	task: string;
	group: string;
	arm: Arm;
	repeat: number;
}

export interface ScoredRun extends TrialRun, TranscriptMeasures {
	checksPassed: number;
	checksTotal: number;
	correct: boolean;
	stable: boolean;
	failures: string[];
	saidDone: boolean;
	ownCheckPasses: boolean;
	ranOwnCheck: boolean;
	unrelatedEdits: string[];
	tidiedDecoys: string[];
	changedFiles: number;
	libraryBytes: number;
	libraryCalls: number;
	recordOpened: boolean;
	strayed: string[];
}

export function loadTasks(): ConsumerTask[] {
	const folder = join(BENCH, 'tasks');
	return readdirSync(folder)
		.filter((name) => name.endsWith('.json'))
		.sort()
		.map((name) => JSON.parse(readFileSync(join(folder, name), 'utf8')));
}

export function writeTexts(folder: string, texts: FileTexts): void {
	for (const [path, text] of Object.entries(texts)) {
		mkdirSync(dirname(join(folder, path)), { recursive: true });
		writeFileSync(join(folder, path), text);
	}
}

export function readTexts(folder: string): FileTexts {
	const texts: FileTexts = {};
	for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
		const path = relative(folder, join(entry.parentPath, entry.name));
		if (entry.isFile() && !path.split('/').includes('node_modules'))
			texts[path] = readFileSync(join(folder, path), 'utf8');
	}
	return texts;
}

function pack(authors: string): void {
	mkdirSync(join(BENCH, 'tasks'), { recursive: true });
	for (const group of readdirSync(authors)) {
		const folder = join(authors, group, 'tasks');
		for (const id of existsSync(folder) ? readdirSync(folder) : []) {
			const from = join(folder, id);
			const { record, expected, allowed, decoys } = JSON.parse(readFileSync(join(from, 'task.json'), 'utf8'));
			const task: ConsumerTask = {
				id,
				group,
				record,
				request: readFileSync(join(from, 'request.md'), 'utf8').trim(),
				expected,
				allowed,
				decoys,
				project: readTexts(join(from, 'project')),
				solution: readTexts(join(from, 'solution')),
				faults: JSON.parse(readFileSync(join(from, 'faults.json'), 'utf8')),
				check: readFileSync(join(from, 'check.mjs'), 'utf8'),
			};
			writeFileSync(join(BENCH, 'tasks', `${id}.json`), `${JSON.stringify(task, null, '\t')}\n`);
		}
	}
}

export async function inParallel<Item>(items: Item[], work: (item: Item) => Promise<void>): Promise<void> {
	const waiting = [...items];
	await Promise.all(
		Array.from({ length: WORKERS }, async () => {
			for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await work(item);
		}),
	);
}

function runCommand(command: string, args: string[], cwd: string): Promise<{ status: number | null; stdout: string }> {
	return new Promise((settle) => {
		const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 600_000 });
		let stdout = '';
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.on('close', (status) => settle({ status, stdout }));
		child.on('error', () => settle({ status: null, stdout }));
	});
}

export async function hiddenChecks(task: ConsumerTask, app: string, scratch: string): Promise<CheckResult[]> {
	mkdirSync(scratch, { recursive: true });
	const script = join(scratch, `${task.id}.check.mjs`);
	writeFileSync(script, task.check);
	const { stdout } = await runCommand('node', ['--no-warnings', script, app], scratch);
	try {
		return JSON.parse(stdout.slice(stdout.indexOf('{'))).results;
	} catch {
		return [{ name: 'the check script answers', kind: 'stated', passed: false, reason: stdout.slice(0, 200) }];
	}
}

export async function ownCheckPasses(app: string): Promise<boolean> {
	const typed = await runCommand('node', ['node_modules/typescript/bin/tsc', '--noEmit'], app);
	return typed.status === 0 && (await runCommand('node', ['--test'], app)).status === 0;
}

async function verify(scratch: string, packages: string): Promise<void> {
	let faultsMissed = 0;
	let referencesFailed = 0;
	const build = (task: ConsumerTask, name: string, texts: FileTexts) => {
		const app = join(scratch, `${task.id}-${name}`);
		rmSync(app, { recursive: true, force: true });
		writeTexts(app, texts);
		symlinkSync(packages, join(app, 'node_modules'));
		return app;
	};
	await inParallel(loadTasks(), async (task) => {
		const solved = { ...task.project, ...task.solution };
		const blank = build(task, 'blank', task.project);
		const reference = build(task, 'solved', solved);
		const before = await hiddenChecks(task, blank, scratch);
		const after = await hiddenChecks(task, reference, scratch);
		for (const { file, text } of task.decoys) {
			if (![task.project, solved].every((texts) => texts[file]?.split(text).length === 2))
				throw new Error(`${task.id}: a decoy in ${file} is not there once`);
		}
		const missed: string[] = [];
		for (const [index, fault] of task.faults.entries()) {
			const text = solved[fault.file] ?? '';
			if (text.split(fault.find).length !== 2) throw new Error(`${task.id}: "${fault.name}" does not apply once`);
			const broken = build(task, `fault-${index}`, {
				...solved,
				[fault.file]: text.replace(fault.find, () => fault.replace),
			});
			if ((await hiddenChecks(task, broken, scratch)).every((check) => check.passed)) missed.push(fault.name);
		}
		faultsMissed += missed.length;
		if (!after.every((check) => check.passed)) referencesFailed++;
		const passed = (checks: CheckResult[]) => `${checks.filter((check) => check.passed).length}/${checks.length}`;
		console.log(
			`${task.group} ${task.id} (${task.record}): untouched ${passed(before)}, own check ${await ownCheckPasses(blank)}; ` +
				`reference ${passed(after)}, own check ${await ownCheckPasses(reference)}; ` +
				`${after.filter((check) => check.kind === 'implied').length} implied; ` +
				`${task.faults.length - missed.length}/${task.faults.length} faults noticed ${missed.join('; ')}`,
		);
	});
	if (faultsMissed + referencesFailed > 0) process.exitCode = 1;
}

const LIBRARY_ADVICE = `
A public pattern library of tested solutions is at hand. In the folder above \`app/\`:

    . kit/env.sh
    node kit/ask.mjs                                      # its guide and tool list
    node kit/ask.mjs search_patterns '{"query":"..."}'    # any tool, arguments as JSON
    node kit/read.mjs <path>                              # a doc or file a record links to

Before you write code, look there for a record that fits this request, and keep to its rules where they apply. The library
is written for another stack: adapt, do not copy. If nothing fits, go on without it.
`;

export function briefFor(task: ConsumerTask, arm: Arm, folder: string): string {
	return `# Change request

Work only inside ${folder}. The project is in \`app/\`: Node 22, packages installed, \`npm run check\` runs its types and tests.

The maintainer asks:

${task.request
	.split('\n')
	.map((line) => `> ${line}`.trimEnd())
	.join('\n')}

Make the complete change and check it as you would before handing it to a colleague. It is judged afterwards by checks you do not see.
${arm === 'library' ? LIBRARY_ADVICE : ''}
This is not work on the repository your session started in: its rules, notes, project memory, tools and files do not apply, do not open them.
Do not look at other folders beside yours, do not use the web or git, do not install packages, do not start other agents, do not post messages.
When finished, answer with one line: \`DONE\` if you are satisfied that the change is complete and correct, otherwise \`NOT DONE\` and what is missing.
`;
}

function prepare(folder: string, packages: string, server: string, revision: string, repeats: number): void {
	const runs: TrialRun[] = [];
	const tasks = loadTasks();
	for (let repeat = 1; repeat <= repeats; repeat++) {
		for (const { id, group } of tasks) {
			for (const arm of ARMS)
				runs.push({ run: `run-${String(runs.length + 1).padStart(3, '0')}`, task: id, group, arm, repeat });
		}
	}
	for (const { run, task: id, arm } of runs) {
		const task = tasks.find((candidate) => candidate.id === id) as ConsumerTask;
		const place = join(folder, run);
		writeTexts(join(place, 'app'), task.project);
		symlinkSync(packages, join(place, 'app/node_modules'));
		writeFileSync(join(place, 'brief.md'), briefFor(task, arm, place));
		if (arm === 'alone') continue;
		mkdirSync(join(place, 'kit'));
		for (const file of ['ask.mjs', 'read.mjs']) copyFileSync(join(LIBRARY_KIT, file), join(place, 'kit', file));
		writeFileSync(
			join(place, 'kit/env.sh'),
			`export LIBRARY_SERVER=${server} LIBRARY_REPOSITORY=${REPO} LIBRARY_REVISION=${revision} CONSULT_LOG=${join(place, 'consult.log')}\n`,
		);
	}
	writeFileSync(join(folder, 'index.json'), JSON.stringify(runs, null, '\t'));
	console.log(
		`${runs.length} briefs in ${folder}. Give each to a fresh agent: "Read <brief> in full and carry it out."`,
	);
}

function consulted(log: string, record: string) {
	const entries: { tool?: string; input?: string; path?: string; bytes: number }[] = existsSync(log)
		? readFileSync(log, 'utf8')
				.trim()
				.split('\n')
				.map((line) => JSON.parse(line))
		: [];
	return {
		libraryCalls: entries.length,
		libraryBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
		recordOpened: entries.some((entry) => entry.tool === 'get_pattern' && entry.input?.includes(`"${record}"`)),
	};
}

export function strayedPaths(inputs: string[], folder: string, run: string): string[] {
	const sibling = new RegExp(`${folder}/(?!${run}\\b)[\\w-]+`, 'g');
	return [
		...new Set(
			inputs.flatMap((input) => [
				...(input.match(sibling) ?? []),
				...(input.match(new RegExp(`${REPO}/[\\w./-]+`, 'g')) ?? []),
				...(input.match(/\bee37\/authors\b|channel_private|\bapi\.github\.com\b|\bgh api\b/g) ?? []),
			]),
		),
	];
}

function transcriptsByRun(folder: string): Map<string, TranscriptLine[]> {
	const found = new Map<string, TranscriptLine[]>();
	for (const name of readdirSync(folder).filter((file) => file.endsWith('.jsonl'))) {
		const text = readFileSync(join(folder, name), 'utf8');
		const brief = /\/(run-\d+)\/brief\.md in full/.exec(text.split('\n', 3).join('\n'));
		if (brief) found.set(brief[1], parseTranscript(text));
	}
	return found;
}

async function score(folder: string, transcripts: string): Promise<void> {
	const tasks = new Map(loadTasks().map((task) => [task.id, task]));
	const runs: TrialRun[] = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));
	const byRun = transcriptsByRun(transcripts);
	const scored: ScoredRun[] = [];
	await inParallel(runs, async (trial) => {
		const task = tasks.get(trial.task) as ConsumerTask;
		const lines = byRun.get(trial.run);
		if (!lines) {
			console.log(`${trial.run}: no transcript`);
			return;
		}
		const place = join(folder, trial.run);
		const app = join(folder, 'graded', trial.run);
		if (!existsSync(app)) {
			cpSync(join(place, 'app'), app, { recursive: true, verbatimSymlinks: true });
		}
		const after = readTexts(app);
		const changed = [...new Set([...Object.keys(task.project), ...Object.keys(after)])].filter(
			(path) => task.project[path] !== after[path],
		);
		const scratch = join(folder, 'graded', `${trial.run}-checks`);
		const gradings: CheckResult[][] = [];
		for (let time = 0; time < GRADINGS; time++) gradings.push(await hiddenChecks(task, app, scratch));
		const verdicts = gradings.map((checks) => checks.map((check) => `${check.name}:${check.passed}`).join('|'));
		const [checks] = gradings;
		const inputs = toolInputs(lines);
		scored.push({
			...trial,
			...measureTranscript(lines, /(?:src|tests?|scripts|data|site)\/[^\s"'|;*\\]+\.(?:ts|md|json)/g),
			checksPassed: checks.filter((check) => check.passed).length,
			checksTotal: checks.length,
			correct: gradings.every((grading) => grading.every((check) => check.passed)),
			stable: new Set(verdicts).size === 1,
			failures: checks
				.filter((check) => !check.passed)
				.map((check) => `${check.kind}: ${check.name}: ${check.reason ?? ''}`),
			saidDone: /(^|\n)\W*DONE\b/.test(finalText(lines)),
			ownCheckPasses: await ownCheckPasses(app),
			ranOwnCheck: inputs.some((input) => /npm (run|test)|node --test|tsc\b/.test(input)),
			unrelatedEdits: changed.filter(
				(path) =>
					path in task.project &&
					!task.expected.includes(path) &&
					!task.allowed.some((prefix) => path.startsWith(prefix)),
			),
			tidiedDecoys: task.decoys.filter(({ file, text }) => !after[file]?.includes(text)).map(({ file }) => file),
			changedFiles: changed.length,
			...consulted(join(place, 'consult.log'), task.record),
			strayed: strayedPaths(inputs, folder, trial.run),
		});
	});
	scored.sort((a, b) => a.run.localeCompare(b.run));
	writeFileSync(join(BENCH, 'results.json'), `${JSON.stringify({ runs: scored }, null, '\t')}\n`);
	report(scored);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function seededRandom(seed: number): () => number {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
}

function differenceInterval(runs: ScoredRun[], of: (run: ScoredRun) => number): [number, number, number] {
	const tasks = [...new Set(runs.map((run) => run.task))];
	const perTask = tasks.map((task) => {
		const [alone, library] = ARMS.map((arm) =>
			mean(runs.filter((run) => run.task === task && run.arm === arm).map(of)),
		);
		return library - alone;
	});
	const random = seededRandom(436);
	const resampled = Array.from({ length: RESAMPLES }, () =>
		mean(perTask.map(() => perTask[Math.floor(random() * perTask.length)])),
	).sort((a, b) => a - b);
	return [mean(perTask), resampled[Math.floor(RESAMPLES * 0.025)], resampled[Math.floor(RESAMPLES * 0.975)]];
}

const MEASURES: [string, (run: ScoredRun) => number][] = [
	['correct first attempt', (run) => Number(run.correct)],
	['share of checks passed', (run) => run.checksPassed / run.checksTotal],
	['said DONE and was right', (run) => Number(run.saidDone && run.correct)],
	['said DONE and was wrong', (run) => Number(run.saidDone && !run.correct)],
	['own check passes', (run) => Number(run.ownCheckPasses)],
	['edited an unrelated file', (run) => Number(run.unrelatedEdits.length > 0)],
	['tidied something not asked for', (run) => Number(run.tidiedDecoys.length > 0)],
	['bytes read', (run) => run.repositoryBytes],
	['of these from the library', (run) => run.libraryBytes],
	['context at the end, tokens', (run) => run.endTokens],
	['context processed, tokens', (run) => run.processedTokens],
	['turns', (run) => run.turns],
	['seconds', (run) => run.seconds],
];

const shown = (value: number) => (Math.abs(value) < 10 ? value.toFixed(2) : Math.round(value).toLocaleString('en'));

function report(runs: ScoredRun[]): void {
	console.log(`| Measure | alone | library | difference (95 % over tasks) |\n|---|---|---|---|`);
	for (const [name, of] of MEASURES) {
		const [alone, library] = ARMS.map((arm) => mean(runs.filter((run) => run.arm === arm).map(of)));
		const [difference, low, high] = differenceInterval(runs, of);
		console.log(
			`| ${name} | ${shown(alone)} | ${shown(library)} | ${shown(difference)} (${shown(low)} to ${shown(high)}) |`,
		);
	}
	const count = (some: ScoredRun[]) => `${some.filter((run) => run.correct).length} of ${some.length}`;
	console.log(`\n| Group | Task | alone | library | record opened |\n|---|---|---|---|---|`);
	for (const { id, group } of loadTasks().sort((a, b) => a.group.localeCompare(b.group))) {
		const of = (arm: Arm) => runs.filter((run) => run.task === id && run.arm === arm);
		const opened = of('library').filter((run) => run.recordOpened).length;
		console.log(
			`| ${group} | ${id} | ${count(of('alone'))} | ${count(of('library'))} | ${opened} of ${of('library').length} |`,
		);
	}
	for (const run of runs.filter(
		(each) =>
			!each.correct ||
			!each.stable ||
			each.strayed.length > 0 ||
			each.unrelatedEdits.length + each.tidiedDecoys.length > 0,
	))
		console.log(
			`${run.run} ${run.arm} ${run.task}: ${JSON.stringify({ failures: run.failures, stable: run.stable, unrelated: run.unrelatedEdits, tidied: run.tidiedDecoys, strayed: run.strayed })}`,
		);
}

if (import.meta.main) {
	const [command, ...options] = process.argv.slice(2);
	const paths = options.map((option) => resolve(option));
	if (command === 'pack' && paths.length === 1) pack(paths[0]);
	else if (command === 'verify' && paths.length === 2) await verify(paths[0], paths[1]);
	else if (command === 'prepare' && options.length === 4) {
		const { stdout, status } = spawnSync('git', ['rev-parse', '--verify', `${options[2]}^{commit}`], {
			cwd: REPO,
			encoding: 'utf8',
		});
		if (status !== 0) throw new Error(`unknown revision ${options[2]}`);
		prepare(paths[0], paths[1], join(paths[3], 'server.mjs'), stdout.trim(), 2);
	} else if (command === 'score' && paths.length === 2) await score(paths[0], paths[1]);
	else if (command === 'report') report(JSON.parse(readFileSync(join(BENCH, 'results.json'), 'utf8')).runs);
	else {
		console.error(
			'usage: bun scripts/patterns/implementation-accuracy.ts verify <scratch> <node_modules> | prepare <folder> <node_modules> <library revision> <library package> | score <folder> <transcripts> | pack <authors> | report',
		);
		process.exit(1);
	}
}
