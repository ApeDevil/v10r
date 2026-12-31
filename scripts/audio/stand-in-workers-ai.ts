import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';
import { TRANSCRIBER_PORT } from '../local-world/world-places.ts';
import { runSpeech } from './speech.ts';
import { SPOKEN_LANGUAGES } from './toolkit.ts';
import { wordsOf } from './word-errors.ts';

export type WorkersAiMood = 'hears' | 'allowance used up' | 'fails';

export interface StandInWorkersAi {
	mood: WorkersAiMood;
	asked: number;
	/** How long the site waited for the last answer. */
	answerSeconds: number;
	close(): void;
}

interface Answer {
	status: number;
	result: object | null;
	errors: { code: number; message: string }[];
}

const RUN = /^\/client\/v4\/accounts\/[0-9a-f]{32}\/ai\/run\/@cf\/openai\/whisper-large-v3-turbo$/;

const NOT_AS_DOCUMENTED = 0;

const refusal = (status: number, code: number, message: string): Answer => ({
	status,
	result: null,
	errors: [{ code, message }],
});

function notAsDocumented(problem: string): Answer {
	console.error(`Workers AI would not take this request: ${problem}`);
	return refusal(400, NOT_AS_DOCUMENTED, problem);
}

/** Codes and fields as on developers.cloudflare.com/workers-ai, `platform/errors` and the model page (2026-12-30). */
const REFUSALS: Record<Exclude<WorkersAiMood, 'hears'>, Answer> = {
	'allowance used up': refusal(
		429,
		3036,
		"You have used up your daily free allocation of 10,000 neurons. Please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.",
	),
	fails: refusal(429, 3040, 'Capacity temporarily exceeded, please try again.'),
};

/**
 * Answers on this machine what Cloudflare Workers AI answers to a recording; the local world sends its calls here.
 * What it was sent stays in the folder as `received-<number>.wav`.
 */
export async function openStandInWorkersAi(folder: string): Promise<StandInWorkersAi> {
	async function hear(body: { audio?: unknown; language?: unknown }): Promise<Answer> {
		const wav = Buffer.from(String(body.audio ?? ''), 'base64');
		const language = SPOKEN_LANGUAGES.find((known) => known === body.language);
		if (!language || wav.toString('latin1', 0, 4) !== 'RIFF')
			return notAsDocumented('the audio is no WAV file or the language is unknown');
		const clip = join(folder, `received-${standIn.asked}.wav`);
		writeFileSync(clip, wav);
		const [text = ''] = await runSpeech({ hear: [{ language, wav: clip }] });
		return {
			status: 200,
			result: {
				text,
				word_count: wordsOf(text).length,
				transcription_info: { language },
				segments: [],
				vtt: 'WEBVTT\n',
			},
			errors: [],
		};
	}

	const server = createServer(async (request, response) => {
		standIn.asked++;
		const askedAt = performance.now();
		let answer: Answer;
		try {
			if (request.method !== 'POST' || !RUN.test(request.url ?? ''))
				answer = notAsDocumented(`${request.method} ${request.url}`);
			else if (!request.headers.authorization?.startsWith('Bearer ')) answer = notAsDocumented('no token');
			else if (standIn.mood !== 'hears') answer = REFUSALS[standIn.mood];
			else answer = await hear((await json(request)) as object);
		} catch (cause) {
			console.error(`The stand-in for Workers AI failed: ${cause}`);
			answer = REFUSALS.fails;
		}
		const { status, result, errors } = answer;
		standIn.answerSeconds = (performance.now() - askedAt) / 1000;
		response
			.writeHead(status, { 'content-type': 'application/json' })
			.end(JSON.stringify({ result, success: errors.length === 0, errors, messages: [] }));
	});
	const standIn: StandInWorkersAi = {
		mood: 'hears',
		asked: 0,
		answerSeconds: 0,
		close() {
			server.close();
			server.closeAllConnections();
		},
	};
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(TRANSCRIBER_PORT, '127.0.0.1', resolve);
	});
	return standIn;
}
