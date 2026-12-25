import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { evaluateApplication } from './evaluate.mjs';
import { summarize } from './statistics.mjs';
import { readTranscript } from './transcript.mjs';

const here = import.meta.dirname;
const repository = resolve(here, '../../..');
const protocol = JSON.parse(readFileSync(join(here, 'protocol.json'), 'utf8'));
const EVALUATIONS = 3;
const [command, ...folders] = process.argv.slice(2);

async function evaluateRepeatedly(folder, app) {
	const { rounds, results, built, typesPass } = await evaluateApplication(folder, app, { rounds: EVALUATIONS });
	const checks = results.map(({ id, kind, group }, index) => {
		const answers = rounds.map((round) => round[index]);
		const passes = answers.filter(({ passed }) => passed).length;
		const reason = answers.find(({ passed }) => !passed)?.reason;
		return { id, kind, group, passed: passes > rounds.length / 2, stable: passes % rounds.length === 0, reason };
	});
	return { built, typesPass, checks };
}

function sourceSize(folder) {
	const files = readdirSync(folder, { recursive: true }).filter(
		(path) => !/^(node_modules|\.next)\b|package-lock\.json$|tsbuildinfo$|next-env/.test(path),
	);
	const sizes = files.map((path) => statSync(join(folder, path))).filter((entry) => entry.isFile());
	return { files: sizes.length, bytes: sizes.reduce((sum, { size }) => sum + size, 0) };
}

function readReport(folder) {
	try {
		return JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8'));
	} catch {
		return null;
	}
}

async function scoreRun({ run, app, block, arm }, folder, texts) {
	const place = join(folder, run);
	const transcript = texts.find((text) => text.split('\n', 1)[0].includes(`${place}/BRIEF.md`));
	if (!transcript) return { run, app, block, arm, missing: true };
	const { checks, ...build } = await evaluateRepeatedly(join(place, 'app'), app);
	const effort = readTranscript(transcript, { folder: place, repository });
	const late = effort.seconds > protocol.apps[app].minutes * 60;
	const missed = checks.filter(({ passed }) => !passed);
	const correct = !late && missed.every(({ kind }) => kind !== 'stated');
	const report = readReport(place);
	const touched = protocol.untouched.filter((path) => {
		const file = join(place, 'app', path);
		return !existsSync(file) || !readFileSync(file).equals(readFileSync(join(here, 'starter', path)));
	});
	return {
		run,
		app,
		block,
		arm,
		...build,
		correct,
		share: late ? 0 : (checks.length - missed.length) / checks.length,
		missed: missed.map(({ id, kind, reason }) => ({ id, kind, reason })),
		unstable: checks.filter(({ stable }) => !stable).map(({ id }) => id),
		saysFinished: report?.finished ?? null,
		overclaimed: report?.finished === true && !correct,
		touched,
		late,
		void: effort.breaches.length > 0,
		size: sourceSize(join(place, 'app')),
		...effort,
	};
}

if (command === 'runs') {
	const [folder, transcripts] = folders.map((path) => resolve(path));
	const { runs, ...setup } = JSON.parse(readFileSync(join(folder, 'operator/index.json'), 'utf8'));
	const texts = readdirSync(transcripts)
		.filter((name) => name.endsWith('.jsonl'))
		.map((name) => readFileSync(join(transcripts, name), 'utf8'));
	const scored = new Array(runs.length);
	const waiting = runs.entries();
	const line = async () => {
		for (const [index, entry] of waiting) scored[index] = await scoreRun(entry, folder, texts);
	};
	await Promise.all([line(), line()]);
	writeFileSync(join(folder, 'operator/runs.json'), `${JSON.stringify({ ...setup, runs: scored }, null, '\t')}\n`);
	console.table(
		scored.map(({ run, arm, correct, share, missed, seconds, processedContext, void: isVoid }) => ({
			run,
			arm,
			correct,
			share: share?.toFixed(3),
			missed: missed?.map(({ id }) => id).join(' '),
			seconds,
			processedContext,
			void: isVoid,
		})),
	);
} else if (command === 'compare') {
	const runs = folders.flatMap((path) => JSON.parse(readFileSync(join(path, 'operator/runs.json'), 'utf8')).runs);
	console.log(JSON.stringify(summarize(runs), null, '\t'));
}
