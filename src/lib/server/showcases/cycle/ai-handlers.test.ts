import { describe, expect, it, vi } from 'vitest';

const spent = vi.hoisted(() => ({
	retrieve: vi.fn(),
	reserveGeneration: vi.fn(),
	loadProviderRegistry: vi.fn(),
	insert: vi.fn(),
}));

vi.mock('#lib/server/ai/index.ts', () => ({
	getActiveProvider: vi.fn(),
	getActiveProviderInfo: vi.fn(),
	loadProviderRegistry: spent.loadProviderRegistry,
	reportedUsage: vi.fn(),
	reserveGeneration: spent.reserveGeneration,
}));
vi.mock('#lib/server/retrieval/index.ts', () => ({ retrieve: spent.retrieve, formatContextForPrompt: vi.fn() }));
vi.mock('#lib/server/db/index.ts', () => ({ db: { insert: spent.insert } }));
vi.mock('#lib/server/db/schema/index.ts', () => ({ cycleRun: {} }));
vi.mock('#lib/server/showcases/row-limit.ts', () => ({ checkRowLimit: vi.fn() }));

const { executeAiCycle } = await import('./ai-handlers');

describe('executeAiCycle — prepared answer under resource pressure', () => {
	it('spends nothing metered and stores nothing, and says why', async () => {
		const result = await executeAiCycle(
			{ query: 'How do budgets work?', simulateError: 'generate', prepared: { reason: 'the budget cannot be read' } },
			'anonymous',
		);
		expect(spent.retrieve).not.toHaveBeenCalled();
		expect(spent.reserveGeneration).not.toHaveBeenCalled();
		expect(spent.loadProviderRegistry).not.toHaveBeenCalled();
		expect(spent.insert).not.toHaveBeenCalled();
		expect(result.success).toBe(true);
		expect(result.answer).toContain('Prepared answer');
		expect(result.answer).toContain('the budget cannot be read');
		expect(result.answer).toContain('How do budgets work?');
		expect(result.trace.spans.map((span) => span.stage)).toEqual([
			'server',
			'embed',
			'retrieve',
			'rank',
			'context',
			'generate',
			'response',
		]);
		expect(result.trace.spans.every((span) => span.status === 'done')).toBe(true);
	});
});
