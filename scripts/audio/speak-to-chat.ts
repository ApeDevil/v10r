/** Speaks to the chat of a production build through a browser's microphone and reads the composer. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type Browser, chromium, devices, type Page } from '@playwright/test';
import { BRIDGE_ORIGIN, CHECKOUT, SITE_ORIGIN } from '../local-world/world-places.ts';
import sentences from './sentences.json' with { type: 'json' };
import { runSpeech } from './speech.ts';
import { openStandInWorkersAi, type StandInWorkersAi, type WorkersAiMood } from './stand-in-workers-ai.ts';
import { SPOKEN_LANGUAGES, type SpokenLanguage } from './toolkit.ts';
import { percent, verdict } from './verdict.ts';

const REPLACED = `Real: the production build, the microphone button, Chromium's recorder, /api/transcription, sign-in check, agreement, counters.
Replaced on this machine: Cloudflare Workers AI (Whisper small instead of large-v3-turbo), the microphone (a spoken clip),
Neon and Upstash (PostgreSQL and Redis), and the way through a sign-in provider (the session is written to the database).`;

const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium';
const TYPED = 'Typed before.';
const AFTER_THE_CLIP_MS = 1_000;
const REMEMBERED_SIGN_IN = 'v10r:signed-in-until';
const WAIT_MS = 45_000;
const WAV_HEADER_BYTES = 44;
const WAV_BYTE_RATE_AT = 28;
const RECORDER_RATE = 48_000;

type Words = Record<string, string>;

interface Resident {
	cookie: { name: string; value: string; url: string; secure: boolean };
}

interface Dictation {
	resident: Resident;
	language: SpokenLanguage;
	clip: string;
	recordsAtWrongRate?: boolean;
}

interface Outcome {
	composer: string;
	said: string;
	sentByItself: string[];
}

const inCheckout = (script: string, ...args: string[]) =>
	execFileSync('bun', ['run', '--silent', script, ...args], {
		cwd: CHECKOUT,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit'],
	});

const wordsOfPage = Object.fromEntries(
	SPOKEN_LANGUAGES.map((language) => [
		language,
		JSON.parse(readFileSync(join(CHECKOUT, `messages/${language}.json`), 'utf8')) as Words,
	]),
) as Record<SpokenLanguage, Words>;

function secondsOf(clip: string): number {
	const wav = readFileSync(clip);
	return (wav.length - WAV_HEADER_BYTES) / wav.readUInt32LE(WAV_BYTE_RATE_AT);
}

async function forgetRecordingsOfToday(): Promise<void> {
	const script = "for _, key in ipairs(redis.call('KEYS', ARGV[1])) do redis.call('DEL', key) end";
	const response = await fetch(BRIDGE_ORIGIN, {
		method: 'POST',
		body: JSON.stringify(['EVAL', script, '0', 'transcription:site:day:*']),
	});
	if (!response.ok) throw new Error(`The local Redis could not be reset: ${await response.text()}`);
}

async function openChat(browser: Browser, { resident, language, recordsAtWrongRate }: Dictation): Promise<Page> {
	const context = await browser.newContext({
		userAgent: devices['Desktop Chrome'].userAgent,
		viewport: { width: 1440, height: 1000 },
		serviceWorkers: 'block',
	});
	await context.addCookies([resident.cookie]);
	const page = await context.newPage();
	if (recordsAtWrongRate) {
		await page.addInitScript((rate) => {
			const Decoder = window.OfflineAudioContext;
			window.OfflineAudioContext = class extends Decoder {
				constructor(channels: number, length: number) {
					super(channels, length, rate);
				}
			} as typeof OfflineAudioContext;
		}, RECORDER_RATE);
	}
	// A public page asks who is signed in only in a browser that has seen an account page before.
	await page.goto(`${SITE_ORIGIN}/account/overview`);
	await page.waitForFunction((key) => localStorage.getItem(key), REMEMBERED_SIGN_IN);
	await page.goto(`${SITE_ORIGIN}${language === 'en' ? '' : `/${language}`}/impressum`);
	await page.getByRole('button', { name: wordsOfPage[language].consent_banner_reject }).click();
	await page.getByRole('button', { name: /Velo/ }).first().click();
	return page;
}

/** One dictation from an empty browser on: typing, agreeing, speaking and stopping. */
async function dictate(dictation: Dictation): Promise<Outcome> {
	const { language, clip } = dictation;
	const words = wordsOfPage[language];
	const browser = await chromium.launch({
		executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || CLOUD_CHROMIUM,
		args: [
			'--use-fake-ui-for-media-stream',
			'--use-fake-device-for-media-stream',
			`--use-file-for-fake-audio-capture=${clip}%noloop`,
		],
	});
	try {
		const page = await openChat(browser, dictation);
		page.setDefaultTimeout(WAIT_MS);
		const sentByItself: string[] = [];
		page.on('request', (request) => {
			const { pathname } = new URL(request.url());
			if (request.method() !== 'GET' && pathname.startsWith('/api/ai/')) sentByItself.push(pathname);
		});
		const chat = page.getByRole('complementary', { name: 'Velo assistant' });
		const field = chat.getByRole('textbox');
		await field.fill(TYPED);
		await chat.getByRole('button', { name: words.composites_voice_input_start }).click();
		await chat.getByRole('button', { name: words.composites_voice_input_cloudflare_agree }).click();
		await chat.locator('[data-voice-input="listening"]').waitFor();
		await page.waitForTimeout(secondsOf(clip) * 1000 + AFTER_THE_CLIP_MS);
		await chat.getByRole('button', { name: words.composites_voice_input_stop }).first().click();
		await chat.locator('[data-voice-input="idle"], [data-voice-input="failed"]').first().waitFor({ state: 'attached' });
		return {
			composer: await field.inputValue(),
			said: (await chat.getByRole('status').allInnerTexts()).join(' '),
			sentByItself,
		};
	} finally {
		await browser.close();
	}
}

function report(isRight: boolean, name: string, findings: string[]): boolean {
	console.log(`${isRight ? 'ok ' : 'BAD'} ${name}`);
	for (const finding of findings) console.log(`      ${finding}`);
	return isRight;
}

const untouched = ({ composer, sentByItself }: Outcome) => composer.startsWith(TYPED) && sentByItself.length === 0;

async function speakEveryLanguage(
	workersAi: StandInWorkersAi,
	clips: Record<SpokenLanguage, string>,
	residents: Resident[],
): Promise<boolean[]> {
	const spoken = [
		...SPOKEN_LANGUAGES.map((language) => ({ language, recordsAtWrongRate: false })),
		{ language: SPOKEN_LANGUAGES[0], recordsAtWrongRate: true },
	];
	// Heard before the chat: read from a cold disk, the model alone outlasts the time the site waits for an answer.
	const heardClean = await runSpeech({
		hear: SPOKEN_LANGUAGES.map((language) => ({ language, wav: clips[language] })),
	});
	const results = [];
	for (const [index, { language, recordsAtWrongRate }] of spoken.entries()) {
		const outcome = await dictate({
			language,
			recordsAtWrongRate,
			clip: clips[language],
			resident: residents[index],
		});
		const expected = sentences[language].join(' ');
		const heard = outcome.composer.slice(TYPED.length).trim();
		const chat = verdict(language, expected, heard);
		const clean = verdict(language, expected, heardClean[SPOKEN_LANGUAGES.indexOf(language)]);
		const isRight = untouched(outcome) && clean.pass && heard !== '' && chat.pass !== recordsAtWrongRate;
		results.push(
			report(isRight, `${language} ${recordsAtWrongRate ? 'recorded at a wrong rate, must fail' : 'spoken'}`, [
				`expected  ${expected}`,
				`heard     ${heard || '(nothing)'}`,
				`score     ${percent(chat.rate)} wrong words, limit ${percent(chat.limit)}, ${chat.pass ? 'passes' : 'fails'}; the clean clip ${percent(clean.rate)}`,
				`service   answered after ${workersAi.answerSeconds.toFixed(1)} s`,
				`composer  typed text ${outcome.composer.startsWith(TYPED) ? 'kept' : 'LOST'}, ${outcome.sentByItself.length === 0 ? 'nothing sent' : `SENT ${outcome.sentByItself}`}`,
				...(outcome.said ? [`said      ${outcome.said}`] : []),
			]),
		);
	}
	return results;
}

async function refuseEveryWay(
	workersAi: StandInWorkersAi,
	clips: { sentence: string; silence: string },
	residents: Resident[],
): Promise<boolean[]> {
	const words = wordsOfPage.en;
	const cases: { name: string; mood: WorkersAiMood; clip: string; message: string; asks: number }[] = [
		{
			name: 'a silent microphone',
			mood: 'hears',
			clip: clips.silence,
			message: words.composites_voice_input_no_speech,
			asks: 0,
		},
		{
			name: 'a failing service',
			mood: 'fails',
			clip: clips.sentence,
			message: words.composites_voice_input_service_closed,
			asks: 1,
		},
		{
			name: 'a used-up allowance',
			mood: 'allowance used up',
			clip: clips.sentence,
			message: words.composites_voice_input_site_limit,
			asks: 1,
		},
		{
			name: 'the next person after a used-up allowance',
			mood: 'hears',
			clip: clips.sentence,
			message: words.composites_voice_input_site_limit,
			asks: 0,
		},
	];
	const results = [];
	for (const [index, { name, mood, clip, message, asks }] of cases.entries()) {
		workersAi.mood = mood;
		const before = workersAi.asked;
		const outcome = await dictate({ language: 'en', clip, resident: residents[index] });
		const asked = workersAi.asked - before;
		const isRight =
			untouched(outcome) && outcome.composer === TYPED && outcome.said.includes(message) && asked === asks;
		results.push(
			report(isRight, name, [
				`expected  ${message}`,
				`said      ${outcome.said || '(nothing)'}`,
				`service   asked ${asked} times, expected ${asks}`,
				`composer  ${outcome.composer}`,
			]),
		);
	}
	return results;
}

export async function speakToChat(keep?: string): Promise<number> {
	console.log(REPLACED);
	const folder = keep ? resolve(keep) : mkdtempSync(join(tmpdir(), 'v10r-chat-voice-'));
	mkdirSync(folder, { recursive: true });
	const inFolder = (name: string) => join(folder, `${name}.wav`);
	let workersAi: StandInWorkersAi | undefined;
	try {
		const clips = Object.fromEntries(SPOKEN_LANGUAGES.map((language) => [language, inFolder(language)])) as Record<
			SpokenLanguage,
			string
		>;
		const short = { sentence: inFolder('sentence'), silence: inFolder('silence') };
		await runSpeech({
			speak: [
				...SPOKEN_LANGUAGES.map((language) => ({
					language,
					text: sentences[language].join(' '),
					wav: clips[language],
				})),
				{ language: 'en', text: sentences.en[0], wav: short.sentence },
			],
			silence: [{ seconds: 2, wav: short.silence }],
		});
		console.log(inCheckout('world:start', '--build'));
		const residents = JSON.parse(inCheckout('world:residents', '--count', '8')) as Resident[];
		await forgetRecordingsOfToday();
		workersAi = await openStandInWorkersAi(folder);
		const spoken = await speakEveryLanguage(workersAi, clips, residents);
		const refused = await refuseEveryWay(workersAi, short, residents.slice(spoken.length));
		await forgetRecordingsOfToday();
		return [...spoken, ...refused].every(Boolean) ? 0 : 1;
	} finally {
		workersAi?.close();
		if (!keep) rmSync(folder, { recursive: true, force: true });
	}
}
