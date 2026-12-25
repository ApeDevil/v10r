import { describe, expect, it } from 'vitest';
import {
	type AttributedLine,
	attributeContext,
	copyBytesIn,
	tokenShares,
} from '../../../scripts/patterns/context-attribution.ts';

const timestamp = '2026-12-25T12:00:00.000Z';

function call(id: string, contextTokens: number, outputTokens: number, content: object[] = []): AttributedLine {
	return {
		type: 'assistant',
		timestamp,
		message: {
			id,
			model: 'a-model',
			usage: {
				input_tokens: 2,
				cache_creation_input_tokens: 8,
				cache_read_input_tokens: contextTokens - 10,
				output_tokens: outputTokens,
			},
			content: content as never,
		},
	};
}

const use = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const answer = (id: string, text: string): AttributedLine => ({
	type: 'user',
	timestamp,
	message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] },
});
const attached = (type: string, text: string): AttributedLine => ({
	timestamp,
	attachment: { type },
	rendered: [{ content: text }],
});

const run: AttributedLine[] = [
	attached('skill_listing', 'skills'),
	{
		timestamp,
		attachment: {
			type: 'instructions',
			files: [
				{ path: '/home/CLAUDE.md', type: 'User', content: 'mine' },
				{ path: '/repo/CLAUDE.md', type: 'Project', content: 'project' },
			],
		},
	},
	call('one', 1_000, 40, [use('a', 'Read', { file_path: '/trial/c-01.md' })]),
	call('one', 1_000, 50, [use('b', 'mcp__memory__memory_read', { path: '/notes' })]),
	answer('a', 'x'.repeat(100)),
	answer('b', 'y'.repeat(300)),
	call('two', 1_450, 20, [use('c', 'Bash', { command: 'grep -rn word mcp/copy.json src' })]),
	answer('c', 'mcp/copy.json:1:word\nsrc/a.ts:2:word'),
	call('three', 1_500, 5),
];

describe('context attribution', () => {
	const attribution = attributeContext(run, '/trial/c-01.md', ['mcp/copy.json']);

	it('keeps byte counts of what was loaded before the first call, never its text', () => {
		expect(attribution.startTokens).toBe(1_000);
		expect(attribution.startBytes).toEqual({
			skillListing: 6,
			personalInstructions: 4,
			repositoryInstructions: 7,
		});
		expect(JSON.stringify(attribution)).not.toMatch(/skills|mine|yyy|word/);
	});

	it('assigns each tool answer to the call that first carries it', () => {
		expect(attribution.steps.map(({ addedBytes }) => addedBytes)).toEqual([
			{},
			{ brief: 100, memoryPage: 300 },
			{ repository: 36 },
		]);
		expect(attribution.steps[0].outputTokens).toBe(50);
	});

	it('accounts for every token of the last call and of all calls together', () => {
		const { atTheEnd, resent } = tokenShares(attribution.steps);
		expect(atTheEnd).toEqual({ start: 1_000, written: 70, added: { brief: 100, memoryPage: 300, repository: 30 } });
		const total = ({ start, written, added }: typeof resent) =>
			start + written + Object.values(added).reduce((sum, tokens) => sum + tokens, 0);
		expect(total(atTheEnd)).toBe(1_500);
		expect(total(resent)).toBe(1_000 + 1_450 + 1_500);
	});

	it('counts search lines that come from a copy, with or without the path of the checkout', () => {
		expect(attribution.copyBytes).toBe('mcp/copy.json:1:word\n'.length);
		expect(attribution.readsCopies).toBe(true);
		expect(copyBytesIn('./mcp/copy.json:1:a\n/t/mcp/copy.json:1:a\nb', ['mcp/copy.json'], '/t')).toBe(36);
	});
});
