import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SERVER_FREE_CORE = [
	'./voice-input.ts',
	'./browser-recognition.ts',
	'./dictation-language.ts',
	'./dictation-text.ts',
	'./voice-input-preference.ts',
	'../audio-activity.ts',
];

function sourcesReachedFrom(entries: string[]): Map<string, string> {
	const sources = new Map<string, string>();
	const waiting = [...entries];
	for (let file = waiting.pop(); file; file = waiting.pop()) {
		if (sources.has(file)) continue;
		const source = readFileSync(new URL(file, import.meta.url), 'utf8');
		sources.set(file, source);
		for (const [, imported] of source.matchAll(/(?:from|import\()\s*'([^']+)'/g)) waiting.push(imported);
	}
	return sources;
}

describe('the server-free core of voice input', () => {
	const sources = sourcesReachedFrom(SERVER_FREE_CORE);

	it('needs only files of its own folder, without a package, a framework or the path through the site', () => {
		expect([...sources.keys()].filter((file) => !SERVER_FREE_CORE.includes(file)).sort()).toEqual([
			'./path-choice.ts',
			'./transcription-path.ts',
		]);
	});

	it('sends no request of its own', () => {
		const requesting = [...sources].filter(([, source]) =>
			/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket)\b/.test(source),
		);
		expect(requesting.map(([file]) => file)).toEqual([]);
	});
});
