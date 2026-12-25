#!/usr/bin/env bun
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import type { ArchitectureModel } from '../../pattern-library/architecture-engineering/architecture-model.ts';
import { DECISION_CATALOG } from '../../pattern-library/architecture-engineering/decision-catalog.ts';
import { modelFromRecommendation } from '../../pattern-library/architecture-engineering/model-from-recommendation.ts';
import type { WorkloadProfile } from '../../pattern-library/architecture-engineering/vocabulary.ts';
import { type ChosenAlternatives, everyCombinationOfAlternatives, recommendationChoosing } from './starting-designs.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIXTURES = join(REPO, 'pattern-library/bench/local-comprehension');
const TRIAL_MATERIALS = [
	'pattern-library/bench/local-comprehension',
	'scripts/architecture/comprehension-trial.ts',
	'scripts/architecture/starting-designs.ts',
	'scripts/architecture/engine-equivalence.ts',
];
const TEST_THAT_STATES_ANSWERS = 'pattern-library/architecture-engineering/architecture-model.test.ts';
const QUESTIONS = 'questions';

interface Trial {
	base: string;
	questions: {
		intro: string;
		cases: { id: string; chosen: ChosenAlternatives; profile: Partial<WorkloadProfile> }[];
		same_design_as: Record<string, string>;
	};
	changes: { id: string; request: string }[];
}

interface PreparedRun {
	run: string;
	version: 'before' | 'after';
	task: string;
}

const trial: Trial = JSON.parse(readFileSync(join(FIXTURES, 'trial.json'), 'utf8'));

type BuildDesign = typeof modelFromRecommendation;

const sorted = (list: Iterable<string>) => [...list].sort();
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function sameDesignAs(decision: string, reference: string): string[] {
	const { alternatives } = DECISION_CATALOG.decisions.find(({ id }) => id === decision) ?? { alternatives: [] };
	const differing = new Set<string>();
	for (const chosen of everyCombinationOfAlternatives()) {
		if (chosen[decision] !== reference) continue;
		const design = JSON.stringify(modelFromRecommendation(recommendationChoosing(chosen, {})));
		for (const { id } of alternatives) {
			if (differing.has(id)) continue;
			const other = modelFromRecommendation(recommendationChoosing({ ...chosen, [decision]: id }, {}));
			if (JSON.stringify(other) !== design) differing.add(id);
		}
	}
	return sorted(alternatives.map(({ id }) => id).filter((id) => id !== reference && !differing.has(id)));
}

function answerKey(): Record<string, unknown> {
	const key: Record<string, unknown> = {};
	for (const { id, chosen, profile } of trial.questions.cases) {
		const { nodes, connections } = modelFromRecommendation(recommendationChoosing(chosen, profile));
		key[`${id}/components`] = Object.fromEntries(nodes.map((node) => [node.id, sorted(node.decisions)]));
		key[`${id}/connections`] = sorted(connections.map(({ from, to, protocol }) => `${from}>${to}:${protocol}`));
		key[`${id}/true_traits`] = Object.fromEntries(
			nodes.map(({ id: node, traits }) => [
				node,
				sorted(Object.entries(traits).flatMap(([trait, on]) => (on ? [trait] : []))),
			]),
		);
	}
	for (const [decision, reference] of Object.entries(trial.questions.same_design_as))
		key[`same/${decision}`] = sameDesignAs(decision, reference);
	return key;
}

function normalized(answer: unknown): unknown {
	if (Array.isArray(answer)) return sorted(answer.map(String));
	if (isObject(answer))
		return Object.fromEntries(Object.entries(answer).map(([name, value]) => [name, normalized(value)]));
	return answer;
}

function questionsBrief(answers: string): string {
	const { intro, cases, same_design_as } = trial.questions;
	const described = cases.map(
		({ id, chosen, profile }) =>
			`### ${id}\n\nChosen alternatives: ${JSON.stringify(chosen)}\nKnown workload factors: ${JSON.stringify(profile)}; every other factor is unknown.`,
	);
	const groups = Object.entries(same_design_as).map(
		([decision, reference]) =>
			`- \`same/${decision}\`: which other alternatives of \`${decision}\` give exactly the same starting design as \`${reference}\`, whatever is chosen for the other decisions?`,
	);
	return `${intro}\n\n${described.join('\n\n')}\n\nWrite one JSON object to ${answers} with these keys, for each case id above:\n\n- \`<case>/components\`: object from each component id in the design to the list of decision ids it is linked to\n- \`<case>/connections\`: list of "from>to:protocol" for every connection in the design\n- \`<case>/true_traits\`: object from each component id to the list of its traits that are true (empty list when none)\n\nand these keys, each a list of alternative ids (empty when none):\n\n${groups.join('\n')}`;
}

function brief(task: string, tree: string, answers: string): string {
	const rules = `Work only inside ${tree}, a full copy of the repository. Every path you read, search or edit must be under it. Do not run code, tests, builds, installs or git commands. Do not start other agents and do not read project memory.`;
	if (task === QUESTIONS)
		return `# Questions about the code\n\n${rules}\n\n${questionsBrief(answers)}\n\nWhen done, answer "done".\n`;
	const change = trial.changes.find(({ id }) => id === task);
	return `# Change request\n\n${rules}\n\nThe maintainer asks:\n\n> ${change?.request}\n\nMake the complete change, including the tests and documents it makes false. When done, answer with one sentence.\n`;
}

function prepare(folder: string, after: string, repeats: number, only?: string): void {
	mkdirSync(folder, { recursive: true });
	const runs: PreparedRun[] = [];
	for (let repeat = 1; repeat <= repeats; repeat++) {
		for (const task of [QUESTIONS, ...trial.changes.map(({ id }) => id)]) {
			if (only && task !== only) continue;
			for (const [version, revision] of [
				['before', trial.base],
				['after', after],
			] as const) {
				const run = `run-${String(runs.length + 1).padStart(2, '0')}`;
				const tree = join(folder, run);
				execFileSync('git', ['worktree', 'add', '-q', '--detach', tree, revision], { cwd: REPO });
				execFileSync('git', ['checkout', '-q', trial.base, '--', TEST_THAT_STATES_ANSWERS], { cwd: tree });
				for (const path of TRIAL_MATERIALS) rmSync(join(tree, path), { recursive: true, force: true });
				writeFileSync(join(folder, `${run}.md`), brief(task, tree, join(folder, `${run}.answers.json`)));
				runs.push({ run, version, task });
			}
		}
	}
	writeFileSync(join(folder, 'index.json'), JSON.stringify(runs, null, '\t'));
}

function expectedChange(task: string, chosen: ChosenAlternatives, before: ArchitectureModel, after: ArchitectureModel) {
	const connection = (from: string, to: string, protocol: string) =>
		after.connections.filter((entry) => entry.from === from && entry.to === to && entry.protocol === protocol).length;
	const pairs = (model: ArchitectureModel) =>
		sorted(model.connections.map(({ from, to, protocol }) => `${from}>${to}:${protocol}`));
	if (task === 'show-live-updates') {
		const style = chosen['interaction-style'];
		if (style !== 'sse' && style !== 'websocket') return isDeepStrictEqual(before, after);
		return (
			isDeepStrictEqual(before.nodes, after.nodes) &&
			isDeepStrictEqual(pairs(after), sorted([...pairs(before), `browser-app>app-server:${style}`]))
		);
	}
	if (chosen['compute-acceleration'] !== 'cache-results') return isDeepStrictEqual(before, after);
	const caches = after.nodes.filter(({ kind }) => kind === 'cache');
	const decisions = ['compute-acceleration', ...(chosen['data-store'] === 'redis-cache' ? ['data-store'] : [])];
	const withoutCache = (model: ArchitectureModel) => ({
		nodes: model.nodes.filter(({ kind }) => kind !== 'cache'),
		connections: pairs(model).filter((pair) => !pair.includes('>cache:')),
	});
	return (
		caches.length === 1 &&
		isDeepStrictEqual(sorted(caches[0].decisions), decisions) &&
		connection('app-server', caches[0].id, 'cache-protocol') === 1 &&
		isDeepStrictEqual(withoutCache(before), withoutCache(after))
	);
}

async function gradeChange(task: string, tree: string): Promise<string[]> {
	const module = join(tree, 'pattern-library/architecture-engineering/model-from-recommendation.ts');
	const build: BuildDesign = (await import(module)).modelFromRecommendation;
	let index = 0;
	for (const chosen of everyCombinationOfAlternatives()) {
		if (index++ % 7 !== 0) continue;
		const recommendation = recommendationChoosing(chosen, { compute: 'heavy', dataOrigin: 'user-device' });
		if (!expectedChange(task, chosen, modelFromRecommendation(recommendation), build(recommendation)))
			return [JSON.stringify(chosen)];
	}
	return [];
}

function gradeAnswers(file: string, key: Record<string, unknown>): string[] {
	const answers = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
	return Object.keys(key).filter((name) => !isDeepStrictEqual(normalized(answers[name]), normalized(key[name])));
}

interface TranscriptBlock {
	type: string;
	id?: string;
	name?: string;
	input?: Record<string, unknown>;
	tool_use_id?: string;
	content?: string | { text?: string }[];
}

function fileNamesIn(tree: string): Set<string> {
	const paths = execFileSync('git', ['ls-files'], { cwd: tree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
	return new Set(paths.split('\n').map((path) => basename(path)));
}

function effortIn(transcript: string, tree: string) {
	const fileNames = fileNamesIn(tree);
	const lines = transcript.split('\n').map((line) => JSON.parse(line));
	const usage = new Map<string, Record<string, number>>();
	const tools = new Map<string, TranscriptBlock>();
	const filesNamed = new Set<string>();
	let bytesRead = 0;
	let model = '';
	for (const { type, message } of lines) {
		if (type === 'assistant' && message.usage) {
			usage.set(message.id, message.usage);
			model = message.model;
		}
		for (const block of (Array.isArray(message?.content) ? message.content : []) as TranscriptBlock[]) {
			if (block.type === 'tool_use' && block.id) tools.set(block.id, block);
			if (block.type !== 'tool_result') continue;
			const tool = tools.get(block.tool_use_id ?? '');
			if (!tool || !['Read', 'Bash', 'Grep', 'Glob'].includes(tool.name ?? '')) continue;
			const input = JSON.stringify(tool.input);
			if (input.includes(`${tree}.md`)) continue;
			for (const [name] of input.matchAll(/[\w+-]+(?:\.[\w-]+)*\.(?:ts|json|md|svelte)\b/g))
				if (fileNames.has(name)) filesNamed.add(name);
			const parts = typeof block.content === 'string' ? [{ text: block.content }] : (block.content ?? []);
			bytesRead += Buffer.byteLength(parts.map((part) => part.text ?? '').join(''));
		}
	}
	const calls = [...usage.values()];
	return {
		model,
		turns: calls.length,
		outputTokens: calls.reduce((sum, call) => sum + call.output_tokens, 0),
		bytesRead,
		filesNamed: sorted(filesNamed),
		seconds: Math.round((Date.parse(lines.at(-1).timestamp) - Date.parse(lines[0].timestamp)) / 1000),
	};
}

async function score(folder: string, transcripts: string): Promise<void> {
	const prepared: PreparedRun[] = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));
	const texts = readdirSync(transcripts)
		.filter((name) => name.endsWith('.jsonl'))
		.map((name) => readFileSync(join(transcripts, name), 'utf8').trim());
	const key = answerKey();
	const results = [];
	for (const { run, version, task } of prepared) {
		const transcript = texts.find((text) =>
			text
				.split('\n', 3)
				.join('\n')
				.includes(join(folder, `${run}.md`)),
		);
		if (!transcript) continue;
		const wrong =
			task === QUESTIONS
				? gradeAnswers(join(folder, `${run}.answers.json`), key)
				: await gradeChange(task, join(folder, run));
		results.push({ run, version, task, wrong, ...effortIn(transcript, join(folder, run)) });
	}
	writeFileSync(join(folder, 'results.json'), `${JSON.stringify({ runs: results }, null, '\t')}\n`);
	console.table(
		results.map(({ filesNamed, wrong, ...run }) => ({ ...run, files: filesNamed.length, wrong: wrong.length })),
	);
}

const [command, folder, option, repeats, only] = process.argv.slice(2);
if (command === 'key') console.log(JSON.stringify(answerKey(), null, '\t'));
else if (command === 'prepare' && folder && option) prepare(resolve(folder), option, Number(repeats ?? 1), only);
else if (command === 'score' && folder && option) await score(resolve(folder), resolve(option));
else {
	console.error(
		'usage: bun scripts/architecture/comprehension-trial.ts key | prepare <folder> <revision after> [repeats] [only this task] | score <folder> <transcripts>',
	);
	process.exit(2);
}
