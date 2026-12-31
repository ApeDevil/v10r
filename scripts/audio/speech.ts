import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { hearingModel, PYTHON, type SpokenLanguage, voiceModel } from './toolkit.ts';

export interface SpeechWork {
	speak?: { language: SpokenLanguage; text: string; wav: string }[];
	damage?: { from: string; wav: string }[];
	silence?: { seconds: number; wav: string }[];
	hear?: { language: SpokenLanguage; wav: string }[];
}

export async function runSpeech({ speak = [], damage = [], silence = [], hear = [] }: SpeechWork): Promise<string[]> {
	if (!existsSync(PYTHON)) throw new Error('The audio tools are not installed. Run: bun run audio setup');
	const worker = spawn(PYTHON, ['-I', join(import.meta.dirname, 'speech.py')]);
	const ended = new Promise<number | null>((resolve, reject) => {
		worker.on('error', reject);
		worker.on('close', resolve);
	});
	worker.stdin.end(
		JSON.stringify({
			speak: speak.map(({ language, text: words, wav }) => ({ text: words, wav, model: voiceModel(language) })),
			damage,
			silence,
			hear,
			hearingModel,
		}),
	);
	const [answer, complaint, status] = await Promise.all([text(worker.stdout), text(worker.stderr), ended]);
	if (status !== 0) throw new Error(`speech.py failed: ${complaint.trim()}`);
	return (JSON.parse(answer) as { heard: string[] }).heard;
}
