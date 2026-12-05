import { describe, expect, it } from 'vitest';
import { createMcpGate, EXPERIENCES_LIMITS, rejectionTally } from './surface-limits.ts';
import { experiencesSurfaceOn } from './surface-switch.ts';

describe('the experiences surface limits', () => {
	it('admits a client up to its allowance, then refuses it without touching others', async () => {
		const gate = createMcpGate();
		for (let index = 0; index < EXPERIENCES_LIMITS.mcpPerClient; index++) {
			expect((await gate.admit('ip:a')).success).toBe(true);
		}
		expect((await gate.admit('ip:a')).success).toBe(false);
		expect((await gate.admit('ip:b')).success).toBe(true);
	});

	it('caps the instance whatever the number of clients (no fail-open path)', async () => {
		const gate = createMcpGate();
		let admitted = 0;
		for (let index = 0; index < EXPERIENCES_LIMITS.mcpPerInstance + 50; index++) {
			if ((await gate.admit(`ip:${index}`)).success) admitted += 1;
		}
		expect(admitted).toBe(EXPERIENCES_LIMITS.mcpPerInstance);
	});

	it('tallies rejections into at most one line a minute', () => {
		const lines: string[] = [];
		let now = 0;
		const tally = rejectionTally(
			(line) => lines.push(line),
			() => now,
		);
		for (let index = 0; index < 1000; index++) tally.note('mcp');
		expect(lines).toHaveLength(0);
		now = 60_000;
		tally.note('mcp');
		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0])).toMatchObject({ tag: 'experiences.rate_limited', rejected: 1001 });
	});

	it('only an explicit "off" switches the surface off', () => {
		expect(experiencesSurfaceOn(undefined)).toBe(true);
		expect(experiencesSurfaceOn('on')).toBe(true);
		expect(experiencesSurfaceOn('off')).toBe(false);
	});
});
