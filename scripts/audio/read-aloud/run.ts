import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import sentences from '../sentences.json' with { type: 'json' };
import type { SoundMeasures } from '../sound-measures.ts';
import sources from '../sources.json' with { type: 'json' };
import { runSpeech } from '../speech.ts';
import { missingSentences, scoreWords, wordsOf } from '../word-errors.ts';
import { type HeardPart, type ListeningFinding, perform, SCENARIOS, type Take } from './scenarios.ts';
import { serveBuild } from './site.ts';

const ROOMS = 5;
const MISSING_SENTENCE = 0.4;
const DISTINCT_LETTERS = 5;

const STAND_INS = `Real: the production build, its controls and narration, Chromium's speech engine, a recording of what it played.
Replaced: the operating system's voices, by the Piper voices of sources.json; sign-in and the stored conversation, by mocked answers;
the microphone, by Chromium's test device. Not shown: other browsers, phones, their voices, or how natural a voice sounds.`;

const { values } = parseArgs({
	options: { only: { type: 'string' }, keep: { type: 'string' }, port: { type: 'string', default: '4186' } },
});

const percent = (rate: number) => `${(rate * 100).toFixed(1)} %`;

/** Words of the left-out parts that the prose does not use in any form, so hearing one means it was read out. */
function tellingWords({ skipped, expected }: HeardPart): string[] {
	const stem = (word: string) => word.slice(0, DISTINCT_LETTERS);
	const prose = new Set(wordsOf(expected.join(' ')).map(stem));
	return [...new Set(wordsOf(skipped))].filter((word) => word.length >= DISTINCT_LETTERS && !prose.has(stem(word)));
}

const sentencesOf = (texts: string[]) => texts.flatMap((text) => text.split(/(?<=\p{L}[.!?:;])\s+/u));

function judge(part: HeardPart, heard: string, clean: string): { findings: ListeningFinding[]; lines: string[] } {
	const expected = part.expected.join(' ');
	const cleanRate = scoreWords(expected, clean).rate;
	const allowed = cleanRate + sources.voices[part.language].limit;
	const { rate } = scoreWords(expected, heard);
	const missing = missingSentences(sentencesOf(part.expected), heard, MISSING_SENTENCE);
	const said = new Set(wordsOf(heard));
	const telling = tellingWords(part);
	const leaked = telling.filter((word) => said.has(word));
	const words = `word errors ${percent(rate)}, clean clip ${percent(cleanRate)}, allowed ${percent(allowed)}`;
	return {
		findings: [
			...(part.interrupted ? [] : [{ what: words, holds: rate <= allowed }]),
			{
				what: missing.length === 0 ? 'no sentence missing' : `missing: ${missing.join(' | ')}`,
				holds: missing.length === 0,
			},
			...(part.skipped
				? [
						{
							what:
								leaked.length === 0
									? `none of ${telling.length} words from code and tables heard`
									: `read out: ${leaked.join(', ')}`,
							holds: telling.length > 0 && leaked.length === 0,
						},
					]
				: []),
		],
		lines: [`expected ${part.language}: ${expected.replace(/\s+/g, ' ')}`, `heard    ${part.language}: ${heard}`],
	};
}

const soundLine = ({ seconds, loudnessDb, clipped, longestGapSeconds }: SoundMeasures) =>
	`sound: ${seconds.toFixed(1)} s recorded, loudness ${Number.isFinite(loudnessDb) ? `${loudnessDb.toFixed(1)} dB` : 'none'}, clipped ${(clipped * 100).toFixed(3)} %, longest gap ${longestGapSeconds.toFixed(1)} s`;

/** Clips that sound right in every other way, to show that the judgement notices what is wrong with them. */
function spokenControls(folder: string): { take: Take; text: string; voice: 'en' | 'de' }[] {
	const control = (
		name: string,
		language: 'en' | 'de',
		skipped: string,
		text: string,
		voice: 'en' | 'de' = language,
	) => ({
		take: {
			name: `control: ${name}`,
			mustPass: false,
			findings: [],
			parts: [
				{
					language,
					expected: sentences[language],
					skipped,
					interrupted: false,
					wav: join(folder, `${name.replaceAll(' ', '-')}.wav`),
				},
			],
		},
		text,
		voice,
	});
	return [
		control('table read out', 'en', 'Giraffe Volcano', `${sentences.en.join(' ')} Giraffe. Volcano.`),
		control('German text, English voice', 'de', '', sentences.de.join(' '), 'en'),
	];
}

async function record(origin: string, folder: string): Promise<Take[]> {
	const chosen = SCENARIOS.filter(({ name }) => !values.only || name.includes(values.only));
	const started = performance.now();
	const takes: Take[] = [];
	const queue = [...chosen.entries()];
	await Promise.all(
		Array.from({ length: ROOMS }, async () => {
			for (let next = queue.shift(); next; next = queue.shift()) {
				const [index, scenario] = next;
				takes[index] = await perform(scenario, origin, folder).catch((error: Error) => ({
					name: scenario.name,
					mustPass: true,
					parts: [],
					findings: [{ what: `could not run: ${error.message}`, holds: false }],
				}));
			}
		}),
	);
	console.log(`Recorded ${takes.length} readings in ${((performance.now() - started) / 1000).toFixed(0)} s.`);
	return takes;
}

async function main(): Promise<number> {
	const folder = values.keep ? resolve(values.keep) : mkdtempSync(join(tmpdir(), 'v10r-read-aloud-'));
	mkdirSync(folder, { recursive: true });
	const site = await serveBuild(Number(values.port));
	try {
		const controls = values.only ? [] : spokenControls(folder);
		const takes = [...(await record(site.origin, folder)), ...controls.map(({ take }) => take)];
		const parts = takes.flatMap((take) => take.parts);
		const references = new Map(
			parts.map(({ language, expected }) => {
				const text = expected.join(' ');
				return [text, { language, text }] as const;
			}),
		);
		const clean = [...references.values()].map((reference, index) => ({
			...reference,
			wav: join(folder, `clean-${index}.wav`),
		}));
		const listened = performance.now();
		const heard = runSpeech({
			speak: [
				...clean,
				...controls.map(({ take, text, voice }) => ({ language: voice, text, wav: take.parts[0]?.wav ?? '' })),
			],
			hear: [...parts, ...clean].map(({ language, wav }) => ({ language, wav })),
		});
		const heardClean = new Map(clean.map(({ text }, index) => [text, heard[parts.length + index] ?? '']));
		console.log(`Written down in ${((performance.now() - listened) / 1000).toFixed(0)} s.\n`);
		console.log(`${STAND_INS}\n`);
		const outcomes = takes.map((take) => {
			const judged = take.parts.map((part) => {
				return judge(part, heard[parts.indexOf(part)] ?? '', heardClean.get(part.expected.join(' ')) ?? '');
			});
			const findings = [...take.findings, ...judged.flatMap((part) => part.findings)];
			const passes = findings.every(({ holds }) => holds);
			const asIntended = passes === take.mustPass;
			console.log(
				`${asIntended ? 'ok ' : 'BAD'} ${take.name}: ${passes ? 'passes' : 'fails'}${take.mustPass ? '' : ', as it must'}`,
			);
			for (const { what, holds } of findings) console.log(`    ${holds ? '+' : '-'} ${what}`);
			if (take.sound) console.log(`    ${soundLine(take.sound)}`);
			for (const line of judged.flatMap((part) => part.lines)) console.log(`      ${line}`);
			return asIntended;
		});
		console.log(`\n${outcomes.filter(Boolean).length} of ${outcomes.length} as intended.`);
		return outcomes.length > 0 && outcomes.every(Boolean) ? 0 : 1;
	} finally {
		site.close();
		if (!values.keep) rmSync(folder, { recursive: true, force: true });
	}
}

process.exitCode = await main();
