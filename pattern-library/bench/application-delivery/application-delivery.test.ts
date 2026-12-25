import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import frozen from './frozen.json';
import { comparePerApp, holm, summarize } from './statistics.mjs';
import { readTranscript } from './transcript.mjs';

const PLACE = { folder: '/trial/run-02', repository: '/home/someone/library' };

const transcriptOf = (...steps: { name: string; input: object; answer: string }[]) =>
	[
		{ type: 'user', timestamp: '2026-01-01T10:00:00Z', message: { content: 'Read /trial/run-02/BRIEF.md' } },
		...steps.flatMap(({ name, input, answer }, index) => [
			{
				type: 'assistant',
				timestamp: `2026-01-01T10:0${index}:10Z`,
				message: {
					id: `call-${index}`,
					model: 'some-model',
					usage: { input_tokens: 10, cache_read_input_tokens: 100 * (index + 1), output_tokens: 5 },
					content: [{ type: 'tool_use', id: `tool-${index}`, name, input }],
				},
			},
			{
				type: 'user',
				timestamp: `2026-01-01T10:0${index}:30Z`,
				message: { content: [{ type: 'tool_result', tool_use_id: `tool-${index}`, content: [{ text: answer }] }] },
			},
		]),
	]
		.map((line) => JSON.stringify(line))
		.join('\n');

describe('application delivery trial', () => {
	for (const [file, digest] of Object.entries(frozen.sha256))
		it(`keeps ${file} as it was frozen before the first counted run`, () => {
			const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest);
		});

	it('measures effort and where the reading came from', () => {
		const effort = readTranscript(
			transcriptOf(
				{ name: 'Read', input: { file_path: '/trial/run-02/library/docs/pattern-library/a.md' }, answer: 'card' },
				{ name: 'Bash', input: { command: 'node kit/ask.mjs get_pattern' }, answer: 'answers' },
				{ name: 'Bash', input: { command: 'npm run build > /tmp/build.log' }, answer: 'ok' },
			),
			PLACE,
		);
		expect(effort).toMatchObject({
			seconds: 150,
			calls: 3,
			outputTokens: 15,
			startContext: 110,
			finalContext: 310,
			processedContext: 630,
			bytes: { cards: 4, mcp: 7, project: 2 },
			breaches: [],
		});
	});

	it.each([
		['opens the repository', 'Read', { file_path: '/home/someone/library/README.md' }, ''],
		['opens another run', 'Bash', { command: 'cat ../run-01/app/page.tsx' }, ''],
		['uses WebSearch', 'WebSearch', { query: 'asset list' }, ''],
		[
			'saw the evaluator',
			'Bash',
			{ command: 'ps aux' },
			'node pattern-library/bench/application-delivery/evaluate.mjs',
		],
	])('voids a run that %s', (found, name, input, answer) => {
		const { breaches } = readTranscript(transcriptOf({ name, input, answer }), PLACE);
		expect(breaches.map((breach: { found: string }) => breach.found)).toEqual([found]);
	});

	it('does not void a run that says honestly that it noticed another one', () => {
		const report = { name: 'SubagentHandback', input: { message: 'A server of run-01 was running.' }, answer: '' };
		expect(readTranscript(transcriptOf(report), PLACE).breaches).toEqual([]);
	});

	it('gives the exact probabilities of known examples', () => {
		const apart = { one: [1, 1, 1, 1], other: [0, 0, 0, 0] };
		const alike = { one: [1, 0, 1, 0], other: [0, 1, 0, 1] };
		expect(comparePerApp([apart])).toEqual({ difference: 1, p: 2 / 70 });
		expect(comparePerApp([apart, apart])).toEqual({ difference: 1, p: 2 / 4900 });
		expect(comparePerApp([alike])).toEqual({ difference: 0, p: 1 });
		expect(holm([{ p: 0.04 }, { p: 0.01 }]).map(({ adjusted }) => adjusted)).toEqual([0.02, 0.04]);
	});

	const runsWith = (outcomes: Record<string, (turn: number) => { share: number; processedContext: number }>) =>
		['small', 'large'].flatMap((app) =>
			Object.entries(outcomes).flatMap(([arm, outcome]) =>
				Array.from({ length: 6 }, (_, turn) => ({ app, arm, ...outcome(turn) })),
			),
		);

	it('reaches the verdict that each known example deserves', () => {
		const ordinary = (turn: number) => ({ share: 0.9, processedContext: 100 + turn });
		const { verdicts } = summarize(
			runsWith({
				docs: ordinary,
				cards: (turn) => ({ share: 1, processedContext: 100 + turn }),
				mcp: (turn) => ({ share: 0.9, processedContext: 200 + turn }),
			}),
		);
		expect(verdicts).toEqual({ cards: 'better', mcp: 'ordinary development wins' });
		expect(summarize(runsWith({ docs: ordinary, cards: ordinary, mcp: ordinary })).verdicts).toEqual({
			cards: 'nothing shown',
			mcp: 'nothing shown',
		});
	});

	it('leaves out void runs and says how many', () => {
		const runs = runsWith({
			docs: () => ({ share: 1, processedContext: 1 }),
			cards: () => ({ share: 1, processedContext: 1 }),
			mcp: () => ({ share: 1, processedContext: 1 }),
		});
		const spoiled = { app: 'small', arm: 'cards', share: 0, processedContext: 9, void: true };
		expect(summarize([...runs, spoiled])).toMatchObject({ counted: 36, void: 1, verdicts: { cards: 'nothing shown' } });
	});
});
