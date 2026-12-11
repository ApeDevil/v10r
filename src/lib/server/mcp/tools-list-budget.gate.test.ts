/**
 * Every MCP session pays for `tools/list` before the first call, so its size is a cost every agent
 * carries. The budget is 2,450 ≈tokens + 10% (2,695), set by ApeDevil and not to be raised to fit
 * new work: a tool that needs more words must take them from another. Measured as JSON
 * characters / 4.
 */
import { describe, expect, it } from 'vitest';
import { TOOLS } from '#mcp/tools.ts';

const BUDGET = 2695;
const approxTokens = (value: unknown) => Math.ceil(JSON.stringify(value).length / 4);

describe('tools/list budget', () => {
	it('lists the tools it measures (an empty list would pass vacuously)', () => {
		expect(TOOLS.length).toBeGreaterThanOrEqual(9);
	});

	it(`stays within ${BUDGET} ≈tokens`, () => {
		expect(approxTokens({ tools: TOOLS })).toBeLessThanOrEqual(BUDGET);
	});
});
