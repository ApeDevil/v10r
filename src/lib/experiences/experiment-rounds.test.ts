import { describe, expect, it } from 'vitest';
import {
	DEFAULT_ROUND,
	EXPERIMENT_ROUNDS,
	experimentSetting,
	parseRound,
	ROUND_CONFIGURATIONS,
} from './experiment-rounds.ts';

describe('experimental rounds', () => {
	it('R0 offers nothing beyond the page, R1 only site tools, R2/R3 no site tools', () => {
		expect(ROUND_CONFIGURATIONS.r0).toMatchObject({ siteTools: false, discoveryHints: false, handoffNamesMcp: false });
		expect(ROUND_CONFIGURATIONS.r1).toMatchObject({ siteTools: true, discoveryHints: false, handoffNamesMcp: false });
		expect(ROUND_CONFIGURATIONS.r2.siteTools).toBe(false);
		expect(ROUND_CONFIGURATIONS.r3.siteTools).toBe(false);
		expect(ROUND_CONFIGURATIONS.r4).toMatchObject({ siteTools: true, discoveryHints: true, handoffNamesMcp: true });
		expect(EXPERIMENT_ROUNDS.every((round) => ROUND_CONFIGURATIONS[round].round === round)).toBe(true);
	});

	it('reads a round from untrusted text', () => {
		expect(parseRound(' R2 ')).toBe('r2');
		expect(parseRound('r9')).toBeUndefined();
		expect(parseRound('<script>')).toBeUndefined();
		expect(parseRound(undefined)).toBeUndefined();
	});

	it('an unpinned page renders the default; switched off, R0 whatever is pinned', () => {
		expect(experimentSetting(undefined, true)).toEqual({ round: DEFAULT_ROUND, pinned: false, surface: true });
		expect(experimentSetting('r1', true)).toEqual({ round: 'r1', pinned: true, surface: true });
		expect(experimentSetting('bogus', true).pinned).toBe(false);
		expect(experimentSetting('r4', false)).toEqual({ round: 'r0', pinned: false, surface: false });
	});
});
