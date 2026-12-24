/**
 * An ingest's enrichments (context sentences, entity extraction) are optional metered work:
 * each reserves its tokens before the model is asked, settles to the reported usage, and a
 * refusal falls back without a model call, leaving the copy degraded and retryable.
 * The model and the budget are mocked; nothing leaves the process.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
	const settle = vi.fn(async () => {});
	return {
		settle,
		generateText: vi.fn(),
		reserveGeneration: vi.fn(async (_id: string, _prompt: string, max: number) => ({
			admitted: true as const,
			reservation: { tokens: max, settle },
		})),
	};
});

vi.mock('ai', () => ({ generateText: fake.generateText }));
vi.mock('#lib/server/ai/index.ts', () => ({
	reserveGeneration: fake.reserveGeneration,
	reportedUsage: (u: { inputTokens?: number; outputTokens?: number } | undefined) =>
		u ? (u.inputTokens ?? 0) + (u.outputTokens ?? 0) : undefined,
}));

const { addContextPrefixes } = await import('./contextual-prep');
const { extractEntities } = await import('./entity-extract');

const model = {} as never;
const refused = {
	admitted: false as const,
	decision: { allowed: false as const, layer: 'rate-limit' as const, reason: 'spent', status: 429 as const },
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('context sentences', () => {
	it('reserve for the owner before asking, and settle to the reported usage', async () => {
		fake.generateText.mockResolvedValueOnce({ text: 'About budgets.', usage: { inputTokens: 40, outputTokens: 5 } });
		const out = await addContextPrefixes(model, 'Doc', [{ content: 'chunk text' } as never], 'owner-1');
		expect(fake.reserveGeneration).toHaveBeenCalledWith('owner-1', expect.stringContaining('chunk text'), 60, {
			optional: true,
		});
		expect(fake.settle).toHaveBeenCalledWith(45);
		expect(fake.generateText.mock.calls[0][0]).toMatchObject({ maxRetries: 1, maxOutputTokens: 60 });
		expect(out.fellBack).toBe(0);
	});

	it('put the title and the chunk into the prompt verbatim', async () => {
		fake.generateText.mockResolvedValueOnce({ text: 'About prices.', usage: undefined });
		const title = 'Fill {chunk} in';
		const content = "costs $& and $' and {title}";
		await addContextPrefixes(model, title, [{ content } as never], 'owner-1');
		const { prompt } = fake.generateText.mock.calls[0][0];
		expect(prompt).toContain(`Document: "${title}"`);
		expect(prompt).toContain(`<chunk>\n${content}\n</chunk>`);
	});

	it('fall back without a model call when the budget refuses', async () => {
		fake.reserveGeneration.mockResolvedValueOnce(refused as never);
		const out = await addContextPrefixes(model, 'Doc', [{ content: 'chunk text' } as never], 'owner-1');
		expect(fake.generateText).not.toHaveBeenCalled();
		expect(out.fellBack).toBe(1);
		expect(out.chunks[0].contextPrefix).toBe('From "Doc":');
	});
});

describe('entity extraction', () => {
	it('marks the section failed, and retryable, without a model call when the budget refuses', async () => {
		fake.reserveGeneration.mockResolvedValueOnce(refused as never);
		const out = await extractEntities('a section', model, 'owner-1');
		expect(fake.generateText).not.toHaveBeenCalled();
		expect(out.failedSections).toBe(1);
	});
});
