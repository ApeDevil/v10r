import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sentences from './sentences.json' with { type: 'json' };
import { withSoundRoom } from './sound-room.ts';
import sources from './sources.json' with { type: 'json' };
import { runSpeech } from './speech.ts';
import { installToolkit, SPOKEN_LANGUAGES, type SpokenLanguage, TOOLKIT_HOME } from './toolkit.ts';
import { scoreWords } from './word-errors.ts';

const USAGE = `bun run audio setup [--here]                      install the tools (--here: outside a cloud session too)
bun run audio say <en|de|ru> "<text>" <out.wav>   speak a text into a clip
bun run audio hear <en|de|ru> <clip.wav>          write down what a clip says
bun run audio check <en|de|ru> <clip.wav> "<expected>"   score a clip, exit 1 above the limit
bun run audio selftest                            clean clips must pass, silence, a wrong sentence and damage must fail
bun run audio room -- <command>                   run a command with a private speaker and speech service`;

const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

function languageOf(value: string | undefined): SpokenLanguage {
	const language = SPOKEN_LANGUAGES.find((known) => known === value);
	if (!language) throw new Error(`Unknown language "${value ?? ''}".\n${USAGE}`);
	return language;
}

function given(value: string | undefined): string {
	if (!value) throw new Error(USAGE);
	return value;
}

async function setup(flags: string[]): Promise<number> {
	if (process.env.CLAUDE_CODE_REMOTE !== 'true' && !flags.includes('--here')) {
		console.error(
			`Not a cloud session, so nothing was changed. "bun run audio setup --here" installs system packages with apt-get and about 1 GB into ${TOOLKIT_HOME}.`,
		);
		return 1;
	}
	const started = performance.now();
	await installToolkit((line) => console.log(line));
	console.log(`Ready in ${((performance.now() - started) / 1000).toFixed(1)} s. Tools: ${TOOLKIT_HOME}`);
	return 0;
}

function verdict(language: SpokenLanguage, expected: string, heard: string) {
	const score = scoreWords(expected, heard);
	return { ...score, limit: sources.voices[language].limit, pass: score.rate <= sources.voices[language].limit };
}

function check(language: SpokenLanguage, clip: string, expected: string): number {
	const [heard = ''] = runSpeech({ hear: [{ language, wav: resolve(clip) }] });
	const { pass, rate, limit, errors, expectedWords } = verdict(language, expected, heard);
	console.log(JSON.stringify({ pass, rate, limit, errors, expectedWords, expected, heard }, null, 2));
	return pass ? 0 : 1;
}

async function selftest(): Promise<number> {
	const folder = mkdtempSync(join(tmpdir(), 'v10r-audio-'));
	try {
		const silence = join(folder, 'silence.wav');
		const clips = SPOKEN_LANGUAGES.map((language) => {
			const text = sentences[language].join(' ');
			const wrong = sentences[language].map((sentence, index, all) => (index === 0 ? all.at(-1) : sentence)).join(' ');
			return { language, text, wrong, clean: join(folder, `${language}.wav`) };
		});
		const cases = clips.flatMap(({ language, text, clean }) => [
			{ language, name: 'clean', expected: text, wav: clean, mustPass: true },
			{ language, name: 'silence', expected: text, wav: silence, mustPass: false },
			{ language, name: 'wrong sentence', expected: text, wav: `${clean}.wrong.wav`, mustPass: false },
			{ language, name: 'damaged', expected: text, wav: `${clean}.damaged.wav`, mustPass: false },
		]);
		runSpeech({
			speak: clips.flatMap(({ language, text, wrong, clean }) => [
				{ language, text, wav: clean },
				{ language, text: wrong, wav: `${clean}.wrong.wav` },
			]),
			damage: clips.map(({ clean }) => ({ from: clean, wav: `${clean}.damaged.wav` })),
			silence: [{ seconds: 5, wav: silence }],
		});
		const [played] = clips;
		if (played) {
			const recorded = join(folder, 'recorded.wav');
			await withSoundRoom(async (sound) => {
				const recording = sound.record(recorded);
				await recording.started;
				sound.play(played.clean);
				await recording.stop();
			});
			cases.push({
				language: played.language,
				name: 'played, recorded',
				expected: played.text,
				wav: recorded,
				mustPass: true,
			});
		}
		const heard = runSpeech({
			hear: cases.map(({ language, wav }) => ({ language, wav })),
		});
		const outcomes = cases.map((entry, index) => {
			const { pass, rate, limit } = verdict(entry.language, entry.expected, heard[index] ?? '');
			const asIntended = pass === entry.mustPass;
			console.log(
				`${asIntended ? 'ok ' : 'BAD'} ${entry.language} ${entry.name.padEnd(16)} word errors ${percent(rate).padStart(6)}, limit ${percent(limit)}, ${pass ? 'passes' : 'fails'}`,
			);
			return asIntended;
		});
		return outcomes.every(Boolean) ? 0 : 1;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

function room(command: string[]): Promise<number> {
	const [program, ...args] = command;
	if (!program) throw new Error(USAGE);
	return withSoundRoom(
		({ env }) =>
			new Promise((settle, reject) => {
				const child = spawn(program, args, { env, stdio: 'inherit' });
				child.on('error', reject);
				child.on('close', (status) => settle(status ?? 1));
			}),
	);
}

async function main([command, ...args]: string[]): Promise<number> {
	switch (command) {
		case 'setup':
			return setup(args);
		case 'say':
			runSpeech({ speak: [{ language: languageOf(args[0]), text: given(args[1]), wav: resolve(given(args[2])) }] });
			return 0;
		case 'hear':
			console.log(runSpeech({ hear: [{ language: languageOf(args[0]), wav: resolve(given(args[1])) }] })[0]);
			return 0;
		case 'check':
			return check(languageOf(args[0]), given(args[1]), given(args[2]));
		case 'selftest':
			return selftest();
		case 'room':
			return room(args[0] === '--' ? args.slice(1) : args);
		default:
			throw new Error(USAGE);
	}
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
