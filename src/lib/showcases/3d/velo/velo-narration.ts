import type { Locale } from '#lib/i18n/index.ts';

/** His voice for one language: the recording, when each line is said, and how loud it is, a digit from 0 to z for each moment. */
export interface VeloNarration {
	voice: string;
	lines: Record<string, readonly [at: number, seconds: number]>;
	loudness: string;
}

type Recorded = Omit<VeloNarration, 'voice'>;

const RECORDINGS: Record<Locale, () => Promise<[{ default: string }, { default: unknown }]>> = {
	en: () => Promise.all([import('./velo-voice.en.mp3?url'), import('./velo-voice.en.json')]),
	de: () => Promise.all([import('./velo-voice.de.mp3?url'), import('./velo-voice.de.json')]),
	ru: () => Promise.all([import('./velo-voice.ru.mp3?url'), import('./velo-voice.ru.json')]),
};

export async function loadVeloNarration(locale: Locale): Promise<VeloNarration> {
	const [{ default: voice }, { default: recorded }] = await RECORDINGS[locale]();
	return { voice, ...(recorded as Recorded) };
}

const LOUDEST = 35;

export const loudnessOf = ({ loudness }: Pick<VeloNarration, 'loudness'>): number[] =>
	Array.from(loudness, (digit) => Number.parseInt(digit, LOUDEST + 1) / LOUDEST);
