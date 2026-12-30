import { join } from 'node:path';
import type { Page } from '@playwright/test';
import sentences from '../sentences.json' with { type: 'json' };
import {
	isQuiet,
	measureSound,
	passage,
	readRecording,
	type SoundMeasures,
	withoutQuietEnds,
	writeClip,
} from '../sound-measures.ts';
import { type SoundRoom, withSoundRoom } from '../sound-room.ts';
import type { SpokenLanguage } from '../toolkit.ts';
import {
	openAnswer,
	openBrowser,
	openPage,
	readingControl,
	sectionText,
	type Utterance,
	untilRead,
	untilSpeaking,
	utterancesOf,
} from './site.ts';

const SETTLE_MS = 700;
const LISTEN_MS = 2_000;
const pauseFor = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ListeningFinding {
	what: string;
	holds: boolean;
}

export interface HeardPart {
	language: SpokenLanguage;
	expected: string[];
	skipped: string;
	wav: string;
	/** A part that was interrupted is judged by its missing sentences, not by words heard twice. */
	interrupted: boolean;
}

export interface Take {
	name: string;
	mustPass: boolean;
	parts: HeardPart[];
	findings: ListeningFinding[];
	sound?: SoundMeasures;
}

export interface Scenario {
	name: string;
	mustPass?: boolean;
	run(stage: Stage): Promise<Pick<Take, 'parts' | 'findings'>>;
}

interface Stage {
	page: Page;
	room: SoundRoom;
	/** Ends the recording; the whole of it, and the stretch between two moments. */
	recorded(): Promise<{ all: Int16Array; between(fromMs: number, toMs: number): Int16Array }>;
	clip(name: string, samples: Int16Array): string;
}

const SECTIONS: Record<SpokenLanguage, { path: string; heading: string }> = {
	en: { path: '/workflows/ai-project-folder', heading: '2-write-the-instructions' },
	de: { path: '/de/workflows/ai-project-folder', heading: '2-die-anweisungen-schreiben' },
	ru: { path: '/ru/workflows/ai-project-folder', heading: '2-написать-инструкции' },
};

const SKIPPED: Record<SpokenLanguage, { code: string; table: string[] }> = {
	en: { code: 'const elephant = "umbrella";', table: ['Giraffe', 'Volcano'] },
	de: { code: 'const elefant = "regenschirm";', table: ['Giraffe', 'Vulkan'] },
	ru: { code: 'const слон = "зонтик";', table: ['Жираф', 'Вулкан'] },
};

const paragraphs = (language: SpokenLanguage) => [
	sentences[language].slice(0, 2).join(' '),
	sentences[language].slice(2).join(' '),
];

function answerIn(language: SpokenLanguage): string {
	const { code, table } = SKIPPED[language];
	const [first, second] = paragraphs(language);
	return [first, `\`\`\`ts\n${code}\n\`\`\``, `| ${table[0]} |\n|---|\n| ${table[1]} |`, second].join('\n\n');
}

const skippedIn = (language: SpokenLanguage) => [SKIPPED[language].code, ...SKIPPED[language].table].join(' ');

const readSection = (language: SpokenLanguage): Scenario => ({
	name: `section ${language}`,
	async run({ page, recorded, clip }) {
		const { path, heading } = SECTIONS[language];
		await page.goto(path, { waitUntil: 'networkidle' });
		const { blocks, skipped } = await sectionText(page, heading);
		await readingControl(page, heading).click();
		await untilSpeaking(page, 1);
		await untilRead(page);
		const wav = clip('whole', (await recorded()).all);
		return {
			parts: [{ language, expected: blocks, skipped, wav, interrupted: false }],
			findings: [],
		};
	},
});

const readAnswer = (
	language: SpokenLanguage,
	name = `answer ${language}`,
	mustPass = true,
	disturb: (stage: Stage) => Promise<void> = async () => {},
): Scenario => ({
	name,
	mustPass,
	async run(stage) {
		const { control } = await openAnswer(stage.page, answerIn(language));
		await control.click();
		await disturb(stage);
		await untilSpeaking(stage.page, 1);
		await untilRead(stage.page);
		const wav = stage.clip('whole', (await stage.recorded()).all);
		return {
			parts: [{ language, expected: sentences[language], skipped: skippedIn(language), wav, interrupted: false }],
			findings: [],
		};
	},
});

const mixedAnswer: Scenario = {
	name: 'answer de, en, de',
	async run({ page, recorded, clip }) {
		const blocks = [
			{ language: 'de' as const, text: paragraphs('de')[0] },
			{ language: 'en' as const, text: paragraphs('en')[0] },
			{ language: 'de' as const, text: paragraphs('de')[1] },
		];
		const { control } = await openAnswer(page, blocks.map(({ text }) => text).join('\n\n'));
		await control.click();
		await untilSpeaking(page, 1);
		await untilRead(page);
		const recording = await recorded();
		const spoken = await utterancesOf(page);
		return {
			parts: blocks.map(({ language, text }, index) => ({
				language,
				expected: [text ?? ''],
				skipped: '',
				wav: clip(`${index + 1}`, recording.between(...stretchOf(spoken[index]))),
				interrupted: false,
			})),
			findings: [
				{
					what: `voices in order: ${spoken.map(({ voiceLang }) => voiceLang).join(', ')}`,
					holds:
						spoken.length === blocks.length &&
						spoken.every(({ voiceLang }, index) => voiceLang === blocks[index]?.language),
				},
			],
		};
	},
};

function stretchOf(said: Utterance | undefined): [number, number] {
	if (said?.startedAt === undefined || said.endedAt === undefined)
		throw new Error('A block was never spoken to its end.');
	return [said.startedAt, said.endedAt];
}

const pauseAndResume = (language: SpokenLanguage): Scenario => ({
	name: `pause ${language}`,
	async run({ page, recorded, clip }) {
		const { chat, control } = await openAnswer(page, answerIn(language));
		await control.click();
		await untilSpeaking(page, 1);
		await pauseFor(3_000);
		const player = chat.getByRole('group', { name: 'Reading controls' });
		const pausedAt = Date.now();
		await player.getByRole('button', { name: 'Pause' }).click();
		await pauseFor(SETTLE_MS + LISTEN_MS);
		const resumedAt = Date.now();
		await player.getByRole('button', { name: 'Resume' }).click();
		await untilRead(page);
		const recording = await recorded();
		return {
			parts: [
				{
					language,
					expected: sentences[language],
					skipped: skippedIn(language),
					wav: clip('whole', recording.all),
					interrupted: true,
				},
			],
			findings: [
				{ what: 'sound before the pause', holds: !isQuiet(recording.between(pausedAt - 1_000, pausedAt)) },
				{ what: 'silence while paused', holds: isQuiet(recording.between(pausedAt + SETTLE_MS, resumedAt)) },
				{ what: 'sound after resuming', holds: !isQuiet(recording.between(resumedAt, resumedAt + 5_000)) },
			],
		};
	},
});

const endedBy = (name: string, end: (answer: Awaited<ReturnType<typeof openAnswer>>) => Promise<void>): Scenario => ({
	name,
	async run({ page, recorded }) {
		const answer = await openAnswer(page, answerIn('en'));
		await answer.control.click();
		await untilSpeaking(page, 1);
		await pauseFor(3_000);
		const endedAt = Date.now();
		await end(answer);
		const quietFrom = Date.now() + SETTLE_MS;
		await pauseFor(SETTLE_MS + LISTEN_MS);
		const state = await answer.control.getAttribute('data-read-aloud-state');
		const recording = await recorded();
		return {
			parts: [],
			findings: [
				{ what: 'sound before', holds: !isQuiet(recording.between(endedAt - 1_000, endedAt)) },
				{ what: 'silence after', holds: isQuiet(recording.between(quietFrom, quietFrom + LISTEN_MS)) },
				{ what: 'the control offers reading again', holds: state === 'idle' },
			],
		};
	},
});

export const SCENARIOS: Scenario[] = [
	readSection('en'),
	readSection('de'),
	readSection('ru'),
	readAnswer('en'),
	readAnswer('de'),
	readAnswer('ru'),
	mixedAnswer,
	pauseAndResume('en'),
	pauseAndResume('de'),
	endedBy('stop', ({ control }) => control.click()),
	endedBy('microphone', async ({ chat }) => {
		await chat.getByRole('button', { name: 'Dictate a message' }).click();
		await chat.getByRole('button', { name: 'Stop dictation' }).first().waitFor();
	}),
	readAnswer('en', 'control: muted', false, async ({ room }) => room.mute(true)),
	readAnswer('en', 'control: cut off', false, async ({ page, room }) => {
		await untilSpeaking(page, 2);
		room.mute(true);
	}),
];

export function perform(scenario: Scenario, origin: string, folder: string): Promise<Take> {
	const file = (name: string) => join(folder, `${scenario.name} ${name}.wav`.replace(/[^\w.]+/g, '-'));
	return withSoundRoom(async (room) => {
		const browser = await openBrowser(room.env);
		try {
			const page = await openPage(browser, origin);
			const raw = file('recording');
			const recording = room.record(raw);
			const startedAt = await recording.started;
			let sound: SoundMeasures | undefined;
			const outcome = await scenario.run({
				page,
				room,
				clip(name, samples) {
					const wav = file(name);
					writeClip(wav, withoutQuietEnds(samples));
					return wav;
				},
				async recorded() {
					await recording.stop();
					const all = readRecording(raw);
					sound = measureSound(all);
					return { all, between: (from, to) => passage(all, from - startedAt, to - startedAt) };
				},
			});
			return { name: scenario.name, mustPass: scenario.mustPass ?? true, sound, ...outcome };
		} finally {
			await browser.close();
		}
	});
}
