import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readTranscript } from '../application-delivery/transcript.mjs';
import { compareArms, readOutcome } from './outcomes.mjs';

const here = import.meta.dirname;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { minutes } = read(join(here, 'protocol.json'));
const { untouched } = read(join(here, '../application-delivery/protocol.json'));
const LEFT_OUT = /(^|\/)(node_modules|\.next|\.git|data|tsconfig\.tsbuildinfo|next-env\.d\.ts)(\/|$)/;

export function sourcesOf(folder) {
	const paths = readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
		.filter((path) => !LEFT_OUT.test(path) && path !== 'package-lock.json');
	return Object.fromEntries(paths.sort().map((path) => [path, readFileSync(join(folder, path), 'utf8')]));
}

function differences(original, changed) {
	const [before, after] = [sourcesOf(original), sourcesOf(changed)];
	const paths = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
		(path) => before[path] !== after[path],
	);
	const numbers = paths.map((path) => {
		const sides = [original, changed].map((folder, side) =>
			[before, after][side][path] === undefined ? '/dev/null' : join(folder, path),
		);
		const { stdout } = spawnSync('git', ['diff', '--no-index', '--numstat', ...sides], { encoding: 'utf8' });
		const [added, removed] = stdout.split('\t').map(Number);
		return { path, added: added || 0, removed: removed || 0 };
	});
	const files = Object.fromEntries(paths.map((path) => [path, after[path] ?? null]));
	return { numbers, files };
}

function untilHandedOver(transcript) {
	const lines = transcript.trim().split('\n');
	const handedOver = lines.findIndex((line) =>
		[JSON.parse(line).message?.content ?? []]
			.flat()
			.some(({ type, name }) => type === 'tool_use' && /Handback$/.test(name)),
	);
	return handedOver < 0 ? transcript : lines.slice(0, handedOver + 1).join('\n');
}

function reportOf(place) {
	try {
		return read(join(place, 'report.json'));
	} catch {
		return null;
	}
}

if (process.argv[2] === 'runs') {
	const [folder, transcripts] = process.argv.slice(3).map((path) => resolve(path));
	const { app, runs } = read(join(folder, 'operator/index.json'));
	const texts = readdirSync(transcripts)
		.filter((name) => name.endsWith('.jsonl'))
		.map((name) => readFileSync(join(transcripts, name), 'utf8'));
	const applications = {};
	const scored = runs.map(({ message, ...entry }) => {
		const place = join(folder, entry.run);
		const transcript = texts.find((text) => text.split('\n', 1)[0].includes(`${place}/BRIEF.md`));
		const effort = readTranscript(untilHandedOver(transcript), {
			folder: place,
			repository: resolve(here, '../../..'),
		});
		const [original, changed] = ['original', 'changed'].map((state) =>
			read(join(folder, 'operator', state, `${entry.run}.json`)),
		);
		const late = effort.seconds > minutes[app] * 60;
		const { numbers, files } = differences(join(folder, 'operator/originals', entry.run), join(place, 'app'));
		const report = reportOf(place);
		const outcome = readOutcome(original.checks, changed.checks, late);
		applications[entry.run] = { files, report };
		return {
			...entry,
			built: changed.built,
			typesPass: changed.typesPass,
			...outcome,
			saysFinished: report?.finished ?? null,
			overclaimed: report?.finished === true && !outcome.complete,
			late,
			void: effort.breaches.length > 0,
			filesChanged: numbers.length,
			linesChanged: numbers.reduce((sum, { added, removed }) => sum + added + removed, 0),
			touched: untouched.filter((path) => path in files),
			...effort,
		};
	});
	writeFileSync(join(folder, 'operator/runs.json'), `${JSON.stringify({ app, runs: scored }, null, '\t')}\n`);
	writeFileSync(join(folder, 'operator/applications.json'), `${JSON.stringify(applications, null, '\t')}\n`);
	console.table(
		scored.map((run) => ({
			run: run.run,
			arm: run.arm,
			change: run.changeShare.toFixed(2),
			missed: run.missed.map(({ id }) => id).join(' '),
			broken: run.broken.map(({ id }) => id).join(' '),
			seconds: run.seconds,
			context: run.processedContext,
			lines: run.linesChanged,
			void: run.void,
		})),
	);
} else if (process.argv[2] === 'compare') {
	const paths = process.argv.slice(3);
	if (!paths.every(existsSync)) throw new Error(`Give the runs.json files, for example ${dirname(here)}`);
	console.log(JSON.stringify(compareArms(paths.flatMap((path) => read(path).runs)), null, '\t'));
}
