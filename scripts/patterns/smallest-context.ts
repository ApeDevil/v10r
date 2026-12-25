import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rankFiles, wordsOf } from './agent-context.ts';
import { type ChangeTask, grade, briefFor as repositoryBrief, tasksIn } from './agent-context-bench.ts';
import {
	finalText,
	measureTranscript,
	parseTranscript,
	type TranscriptLine,
	type TranscriptMeasures,
	toolInputs,
} from './agent-transcript.ts';
import {
	type ConsumerTask,
	hiddenChecks,
	inParallel,
	loadTasks,
	ownCheckPasses,
	briefFor as projectBrief,
	readTexts,
	strayedPaths,
	writeTexts,
} from './implementation-accuracy.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BENCH = join(REPO, 'pattern-library/bench');
const RESULTS = join(BENCH, 'smallest-context/results.json');
const LEVELS = ['none', 'card', 'excerpt', 'full'] as const;
const LARGEST_BYTES = { card: 4_000, excerpt: 12_000, full: 48_000 } as const;
const REPEATS = 2;
const GRADINGS = 3;
const FILES_NAMED = 12;

type Level = (typeof LEVELS)[number];
type HandedLevel = keyof typeof LARGEST_BYTES;
type Setting = 'pattern' | 'repository';

interface LibraryRecord {
	id: string;
	title: string;
	summary: string;
	when_to_use: string;
	avoid_when?: string[];
	invariants?: { text: string }[];
	emulation_notes?: string[];
	risk?: string;
	docs?: { path: string }[];
	code?: { path: string }[];
}

interface ContextTrial {
	run: string;
	setting: Setting;
	task: string;
	type: string;
	level: Level;
	repeat: number;
	handedBytes: number;
	cutShort: boolean;
}

interface ContextRun extends ContextTrial, TranscriptMeasures {
	recorded: boolean;
	correct: boolean;
	checksPassed: number | null;
	checksTotal: number | null;
	failures: string[];
	saidDone: boolean | null;
	strayed: string[];
}

const CHECKS_BOTH_REVIEWERS_CALLED_OPEN = [
	'a turn that ended without an answer does not pass',
	'removing a question of the standard, or all of them, is not accepted',
	'an unknown exhibit or language is refused in the way staff know',
];

export function clipLines(text: string, largest: number): string {
	if (Buffer.byteLength(text) <= largest) return text;
	const kept: string[] = [];
	let used = 0;
	for (const line of text.split('\n')) {
		used += Buffer.byteLength(line) + 1;
		if (used > largest) break;
		kept.push(line);
	}
	return kept.join('\n');
}

function bulletsUnder(heading: string, lines: string[] = []): string {
	return lines.length === 0 ? '' : `\n## ${heading}\n${lines.map((line) => `- ${line}`).join('\n')}\n`;
}

export function recordCard(record: LibraryRecord): string {
	return [
		`# ${record.title} (${record.id})\n\n${record.summary}\n\nUse: ${record.when_to_use}\n`,
		bulletsUnder('Avoid when', record.avoid_when),
		bulletsUnder(
			'Must hold',
			record.invariants?.map((invariant) => invariant.text),
		),
		bulletsUnder('When adapting', record.emulation_notes),
		record.risk ? `\nRisk: ${record.risk}\n` : '',
	].join('');
}

function headingSections(text: string): string[] {
	const sections: string[] = [];
	let fenced = false;
	let current: string[] = [];
	for (const line of text.split('\n')) {
		if (line.startsWith('```')) fenced = !fenced;
		if (!fenced && /^#{2,3} /.test(line)) {
			sections.push(current.join('\n'));
			current = [];
		}
		current.push(line);
	}
	return [...sections, current.join('\n')].filter((section) => section.trim());
}

function sharedWords(text: string, asked: Set<string>): number {
	return new Set(wordsOf(text).filter((word) => asked.has(word))).size;
}

const slugOf = (section: string) =>
	(/^#{2,3} (.+)/.exec(section)?.[1] ?? '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N} -]/gu, '')
		.trim()
		.replaceAll(' ', '-');

function citedFiles(library: string, path: string): string[] {
	const tracked = execFileSync('git', ['ls-files', '--', `:(literal)${path}`], { cwd: library, encoding: 'utf8' });
	return tracked.split('\n').filter((file) => file && !/\.(test|spec)\.ts$/.test(file));
}

const textIn = (library: string, path: string) => readFileSync(join(library, path), 'utf8');

function recordExcerpt(record: LibraryRecord, request: string, library: string): string {
	const asked = new Set(wordsOf(`${request} ${record.title} ${record.summary}`));
	const closest = (sections: string[]) =>
		sections.reduce((best, section) => (sharedWords(section, asked) > sharedWords(best, asked) ? section : best), '');
	const card = recordCard(record);
	const parts = [card];
	let left = LARGEST_BYTES.excerpt - Buffer.byteLength(card);
	const [doc] = record.docs ?? [];
	if (doc) {
		const [path, anchor] = doc.path.split('#');
		const sections = headingSections(textIn(library, path));
		const cited = sections.find((section) => anchor && slugOf(section) === anchor) ?? closest(sections);
		const shown = clipLines(cited, left / 2);
		parts.push(`\n# From ${path}\n\n${shown}\n`);
		left -= Buffer.byteLength(shown);
	}
	const files = (record.code ?? [])
		.flatMap(({ path }) => citedFiles(library, path))
		.filter((path) => !path.endsWith('.json'));
	const ranked = files
		.map((path) => ({ path, text: textIn(library, path) }))
		.sort((a, b) => sharedWords(b.text, asked) - sharedWords(a.text, asked));
	for (const { path, text } of ranked.slice(0, 2)) {
		const shown = clipLines(text, left - 200);
		if (left < 600) break;
		parts.push(`\n# From ${path}\n\n\`\`\`\n${shown}\n\`\`\`\n`);
		left -= Buffer.byteLength(shown) + 100;
	}
	return clipLines(parts.join(''), LARGEST_BYTES.excerpt);
}

function wholeGuidance(record: LibraryRecord, answer: string, library: string): string {
	const docs = [...new Set((record.docs ?? []).map(({ path }) => path.split('#')[0]))];
	const code = (record.code ?? []).flatMap(({ path }) => citedFiles(library, path));
	const files = [...docs, ...code].map((path) => `\n# ${path}\n\n${textIn(library, path)}\n`);
	return [answer, ...files].join('\n');
}

const HANDOVER = `
From a public library of tested solutions, this was picked for the request. It is written for another stack: adapt, do not
copy, and keep to its rules where they apply. It is all you get from that library.

<library>
`;

function patternBrief(task: ConsumerTask, place: string, context: string): string {
	const alone = projectBrief(task, 'alone', place);
	const boundary = '\nThis is not work on the repository';
	if (alone.split(boundary).length !== 2) throw new Error('the brief of #436 has changed');
	return alone.replace(boundary, () => `${HANDOVER}${context.trim()}\n</library>\n${boundary}`);
}

function namedPaths(tree: string, request: string): string {
	const { shown, named } = rankFiles(tree, request, FILES_NAMED);
	return [...shown.map(({ path, because }) => `- ${path} (${because})`), ...named.map((path) => `- ${path}`)].join(
		'\n',
	);
}

function wholeFiles(tree: string, request: string): string {
	const { shown } = rankFiles(tree, request, FILES_NAMED);
	return shown.map(({ path, lines }) => `### ${path}\n${lines.filter((line) => line.trim()).join('\n')}`).join('\n\n');
}

function repositoryContext(tree: string, request: string, level: 'card' | 'full'): string {
	return level === 'card' ? namedPaths(tree, request) : wholeFiles(tree, request);
}

const REPOSITORY_PREFACE: Record<'card' | 'full', string> = {
	card: 'These paths were picked from the repository by a script from the request text. They can be incomplete or beside the point. Start from them, and search or read (line ranges, not whole files) only for what they lack.',
	full: 'These files were picked from the repository by a script from the request text, blank lines removed. They can be incomplete or beside the point. Start from them, and search or read (line ranges, not whole files) only for what they lack.',
};

function repositoryLevelBrief(task: ChangeTask, tree: string, context: string, level: 'card' | 'full'): string {
	return `${repositoryBrief(task, 'ordinary', tree, '')}\n${REPOSITORY_PREFACE[level]}\n\n${context}\n`;
}

async function libraryAnswers(library: string): Promise<(id: string) => string> {
	const { handleToolCall } = await import(join(library, 'mcp/tools.ts'));
	const { loadRegistry } = await import(join(library, 'pattern-library/load.ts'));
	const loaded = loadRegistry(join(library, 'pattern-library'));
	if (!loaded.registry) throw new Error(loaded.error);
	const context = { registry: loaded.registry, loadError: null, root: library };
	return (id) => handleToolCall('get_pattern', { id }, context).content[0].text;
}

async function patternContexts(library: string): Promise<(task: ConsumerTask, level: HandedLevel) => string> {
	const { patterns } = JSON.parse(textIn(library, 'pattern-library/registry.json')) as { patterns: LibraryRecord[] };
	const answer = await libraryAnswers(library);
	return (task, level) => {
		const record = patterns.find(({ id }) => id === task.record);
		if (!record) throw new Error(`${task.record} is not in ${library}`);
		if (level === 'card') return recordCard(record);
		return level === 'excerpt'
			? recordExcerpt(record, task.request, library)
			: wholeGuidance(record, answer(record.id), library);
	};
}

async function prepare(folder: string, packages: string, library: string): Promise<void> {
	mkdirSync(folder, { recursive: true });
	const contextOf = await patternContexts(library);
	const trials: ContextTrial[] = [];
	const nextTrial = (
		trial: Pick<ContextTrial, 'setting' | 'task' | 'type' | 'repeat'> & { level: HandedLevel },
		context: string,
	) => {
		const handed = clipLines(context, LARGEST_BYTES[trial.level]);
		const run = `run-${String(trials.length + 1).padStart(3, '0')}`;
		trials.push({ run, ...trial, handedBytes: Buffer.byteLength(handed), cutShort: handed !== context });
		return { handed, place: join(folder, run) };
	};
	for (let repeat = 1; repeat <= REPEATS; repeat++) {
		for (const task of loadTasks()) {
			for (const level of ['card', 'excerpt', 'full'] as const) {
				const trial = { setting: 'pattern', task: task.id, type: task.group, level, repeat } as const;
				const { handed, place } = nextTrial(trial, contextOf(task, level));
				writeTexts(join(place, 'app'), task.project);
				symlinkSync(packages, join(place, 'app/node_modules'));
				writeFileSync(join(place, 'brief.md'), patternBrief(task, place, handed));
			}
		}
	}
	const { base, tasks } = tasksIn('holdout.json');
	const picked = new Map<string, string>();
	for (let repeat = 1; repeat <= REPEATS; repeat++) {
		for (const task of tasks) {
			for (const level of ['card', 'full'] as const) {
				const place = join(folder, `run-${String(trials.length + 1).padStart(3, '0')}`);
				const tree = join(place, 'tree');
				mkdirSync(place);
				execFileSync('git', ['worktree', 'add', '-q', '--detach', tree, base], { cwd: REPO });
				const trial = { setting: 'repository', task: task.id, type: task.kind, level, repeat } as const;
				const key = `${task.id} ${level}`;
				const context = picked.get(key) ?? repositoryContext(tree, task.request, level);
				picked.set(key, context);
				const { handed } = nextTrial(trial, context);
				writeFileSync(join(place, 'brief.md'), repositoryLevelBrief(task, tree, handed, level));
			}
		}
	}
	writeFileSync(join(folder, 'index.json'), JSON.stringify(trials, null, '\t'));
	console.log(
		`${trials.length} briefs in ${folder}. Give each to a fresh agent: "With the Read tool, read <brief> in full and carry it out."`,
	);
}

function recordedRuns(): ContextRun[] {
	const accuracy = JSON.parse(readFileSync(join(BENCH, 'implementation-accuracy/results.json'), 'utf8')).runs;
	const context = JSON.parse(readFileSync(join(BENCH, 'agent-context/results.json'), 'utf8')).runs;
	const kinds = new Map(tasksIn('holdout.json').tasks.map((task) => [task.id, task.kind]));
	const levelOf: Record<string, Level | undefined> = { ordinary: 'none', targeted: 'excerpt' };
	const measured = (run: TranscriptMeasures): TranscriptMeasures => ({
		model: run.model,
		turns: run.turns,
		startTokens: run.startTokens,
		endTokens: run.endTokens,
		processedTokens: run.processedTokens,
		outputTokens: run.outputTokens,
		repositoryBytes: run.repositoryBytes,
		memoryBytes: run.memoryBytes,
		filesOpened: run.filesOpened,
		seconds: run.seconds,
	});
	return [
		...accuracy
			.filter((run: { arm: string }) => run.arm === 'alone')
			.map((run: ContextRun & { group: string }) => ({
				...measured(run),
				run: `436-${run.run}`,
				setting: 'pattern',
				task: run.task,
				type: run.group,
				level: 'none',
				repeat: run.repeat,
				handedBytes: 0,
				cutShort: false,
				recorded: true,
				correct: run.correct,
				checksPassed: run.checksPassed,
				checksTotal: run.checksTotal,
				failures: run.failures,
				saidDone: run.saidDone,
				strayed: run.strayed,
			})),
		...context
			.filter((run: { set: string; arm: string }) => run.set === 'held-out' && levelOf[run.arm])
			.map((run: ContextRun & { arm: string; contextBytes: number; pass: boolean }) => ({
				...measured(run),
				run: `407-${run.run}`,
				setting: 'repository',
				task: run.task,
				type: kinds.get(run.task) ?? '',
				level: levelOf[run.arm] ?? 'none',
				repeat: run.repeat,
				handedBytes: run.contextBytes,
				cutShort: false,
				recorded: true,
				correct: run.pass,
				checksPassed: null,
				checksTotal: null,
				failures: run.failures,
				saidDone: null,
				strayed: [],
			})),
	];
}

function transcriptsByRun(folder: string): Map<string, TranscriptLine[]> {
	const found = new Map<string, TranscriptLine[]>();
	for (const name of readdirSync(folder).filter((file) => file.endsWith('.jsonl'))) {
		const text = readFileSync(join(folder, name), 'utf8');
		const brief = /\/(run-\d+)\/brief\.md in full/.exec(text.split('\n', 3).join('\n'));
		if (!brief) continue;
		if (found.has(brief[1])) throw new Error(`${brief[1]} has two transcripts`);
		found.set(brief[1], parseTranscript(text));
	}
	return found;
}

async function judgedProject(task: ConsumerTask, folder: string, run: string) {
	const app = join(folder, 'graded', run);
	if (!existsSync(app)) cpSync(join(folder, run, 'app'), app, { recursive: true, verbatimSymlinks: true });
	const gradings = [];
	for (let time = 0; time < GRADINGS; time++)
		gradings.push(await hiddenChecks(task, app, join(folder, 'graded', `${run}-checks`)));
	const [checks] = gradings;
	const verdict = (some: typeof checks) => some.map((check) => `${check.name}:${check.passed}`).join('|');
	if (gradings.some((grading) => verdict(grading) !== verdict(checks))) throw new Error(`${run}: gradings disagree`);
	return {
		correct: checks.every((check) => check.passed),
		checksPassed: checks.filter((check) => check.passed).length,
		checksTotal: checks.length,
		failures: checks
			.filter((check) => !check.passed)
			.map((check) => `${check.kind}: ${check.name}: ${check.reason ?? ''}`)
			.concat((await ownCheckPasses(app)) ? [] : ["note: the project's own check fails"]),
		changed: Object.entries(readTexts(app)).some(([path, text]) => task.project[path] !== text),
	};
}

async function score(folder: string, transcripts: string): Promise<void> {
	const projects = new Map(loadTasks().map((task) => [task.id, task]));
	const changes = new Map(tasksIn('holdout.json').tasks.map((task) => [task.id, task]));
	const trials: ContextTrial[] = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));
	const byRun = transcriptsByRun(transcripts);
	const scored: ContextRun[] = [];
	await inParallel(trials, async (trial) => {
		const lines = byRun.get(trial.run);
		if (!lines) {
			console.log(`${trial.run}: no transcript`);
			return;
		}
		const measures = measureTranscript(
			lines,
			/(?:src|docs|messages|mcp|tests?|scripts|data|site)\/[^\s"'|;*\\]+\.(?:ts|md|json|svelte|js|css)/g,
		);
		const common = {
			...trial,
			...measures,
			recorded: false,
			saidDone: /(^|\n)\W*DONE\b/.test(finalText(lines)),
			strayed: strayedPaths(toolInputs(lines), folder, trial.run),
		};
		const project = projects.get(trial.task);
		if (trial.setting === 'pattern' && project) {
			const { changed, ...judged } = await judgedProject(project, folder, trial.run);
			if (!changed) console.log(`${trial.run}: nothing was changed`);
			scored.push({ ...common, ...judged });
			return;
		}
		const { pass, failures } = await grade(changes.get(trial.task) as ChangeTask, join(folder, trial.run, 'tree'));
		scored.push({ ...common, correct: pass, checksPassed: null, checksTotal: null, failures, saidDone: null });
	});
	scored.sort((a, b) => a.run.localeCompare(b.run));
	writeFileSync(RESULTS, `${JSON.stringify({ runs: scored }, null, '\t')}\n`);
	report(scored);
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function correctWithoutOpenChecks(run: Pick<ContextRun, 'correct' | 'failures'>): boolean {
	return (
		run.correct ||
		(run.failures.length > 0 &&
			run.failures.every((failure) =>
				CHECKS_BOTH_REVIEWERS_CALLED_OPEN.some((open) => failure.startsWith(`implied: ${open}`)),
			))
	);
}

export function smallestLevelNeverWrongAbove(runs: { level: Level; correct: boolean }[]): Level | null {
	let smallest: Level | null = null;
	for (const level of [...LEVELS].reverse()) {
		const some = runs.filter((run) => run.level === level);
		if (some.length === 0 || some.some((run) => !run.correct)) break;
		smallest = level;
	}
	return smallest;
}

function report(fresh: ContextRun[]): void {
	const runs = [...recordedRuns(), ...fresh];
	const count = (some: ContextRun[]) => `${some.filter((run) => run.correct).length} of ${some.length}`;
	const whole = (some: ContextRun[], of: (run: ContextRun) => number) =>
		some.length === 0 ? '-' : Math.round(mean(some.map(of))).toLocaleString('en');
	for (const setting of ['pattern', 'repository'] as const) {
		const of = runs.filter((run) => run.setting === setting);
		console.log(
			`\n## ${setting}\n\n| Level | Correct | Without open checks | Handed, bytes | Cut short | Read, bytes | Added tokens | Added, runs without the memory page | Final, tokens | Processed, tokens | Turns | Seconds |\n|---|---|---|---|---|---|---|---|---|---|---|---|`,
		);
		for (const level of LEVELS) {
			const some = of.filter((run) => run.level === level);
			const undistracted = some.filter((run) => run.memoryBytes === 0);
			console.log(
				`| ${level}${some.some((run) => run.recorded) ? ' (recorded)' : ''} | ${count(some)} | ${some.filter(correctWithoutOpenChecks).length} of ${some.length} | ${whole(some, (run) => run.handedBytes)} | ${some.filter((run) => run.cutShort).length} | ${whole(some, (run) => run.repositoryBytes)} | ${whole(some, (run) => run.endTokens - run.startTokens)} | ${whole(undistracted, (run) => run.endTokens - run.startTokens)} (${undistracted.length}) | ${whole(some, (run) => run.endTokens)} | ${whole(some, (run) => run.processedTokens)} | ${whole(some, (run) => run.turns)} | ${whole(some, (run) => run.seconds)} |`,
			);
		}
		for (const by of ['type', 'task'] as const) {
			console.log(
				`\n| ${by} | ${LEVELS.join(' | ')} | Smallest reliable | Without open checks |\n|---|---|---|---|---|---|---|`,
			);
			for (const name of [...new Set(of.map((run) => run[by]))]) {
				const some = of.filter((run) => run[by] === name);
				const lenient = some.map((run) => ({ level: run.level, correct: correctWithoutOpenChecks(run) }));
				console.log(
					`| ${name} | ${LEVELS.map((level) => count(some.filter((run) => run.level === level))).join(' | ')} | ${smallestLevelNeverWrongAbove(some) ?? 'not found'} | ${smallestLevelNeverWrongAbove(lenient) ?? 'not found'} |`,
				);
			}
		}
	}
	console.log('');
	for (const run of fresh.filter((each) => !each.correct || each.failures.length > 0 || each.strayed.length > 0))
		console.log(
			`${run.run} ${run.level} ${run.task}: ${JSON.stringify({ failures: run.failures, strayed: run.strayed })}`,
		);
}

if (import.meta.main) {
	const [command, ...options] = process.argv.slice(2);
	const paths = options.map((option) => resolve(option));
	if (command === 'prepare' && paths.length === 3) await prepare(paths[0], paths[1], paths[2]);
	else if (command === 'score' && paths.length === 2) await score(paths[0], paths[1]);
	else if (command === 'report') report(JSON.parse(readFileSync(RESULTS, 'utf8')).runs);
	else {
		console.error(
			'usage: bun scripts/patterns/smallest-context.ts prepare <folder> <node_modules> <library checkout> | score <folder> <transcripts> | report',
		);
		process.exit(1);
	}
}
