import sources from './sources.json' with { type: 'json' };
import type { SpokenLanguage } from './toolkit.ts';
import { scoreWords } from './word-errors.ts';

export const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

export function verdict(language: SpokenLanguage, expected: string, heard: string) {
	const { limit } = sources.voices[language];
	const score = scoreWords(expected, heard);
	return { ...score, limit, pass: score.rate <= limit };
}
