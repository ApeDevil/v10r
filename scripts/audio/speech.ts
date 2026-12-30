import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { hearingModel, PYTHON, type SpokenLanguage, voiceModel } from './toolkit.ts';

export interface SpeechWork {
	speak?: { language: SpokenLanguage; text: string; wav: string }[];
	damage?: { from: string; wav: string }[];
	silence?: { seconds: number; wav: string }[];
	hear?: { language: SpokenLanguage; wav: string }[];
}

export function runSpeech({ speak = [], damage = [], silence = [], hear = [] }: SpeechWork): string[] {
	if (!existsSync(PYTHON)) throw new Error('The audio tools are not installed. Run: bun run audio setup');
	const worker = spawnSync(PYTHON, ['-I', join(import.meta.dirname, 'speech.py')], {
		input: JSON.stringify({
			speak: speak.map(({ language, text, wav }) => ({ text, wav, model: voiceModel(language) })),
			damage,
			silence,
			hear,
			hearingModel,
		}),
		encoding: 'utf8',
		maxBuffer: 16 * 1024 * 1024,
	});
	if (worker.status !== 0) throw new Error(`speech.py failed: ${worker.stderr.trim()}`);
	return (JSON.parse(worker.stdout) as { heard: string[] }).heard;
}
