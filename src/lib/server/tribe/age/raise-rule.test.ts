import { describe, expect, it } from 'vitest';
import type { VotableAgeLevel } from '#lib/tribe/age.ts';
import { votedAgeLevel } from './raise-rule.ts';

const votes = (ageLevel: VotableAgeLevel, establishedVotes: number, newAccountVotes = 0) => ({
	ageLevel,
	establishedVotes,
	newAccountVotes,
});

describe('how many votes raise an age level', () => {
	it.each([
		['nobody', [], 0],
		['nine established accounts', [votes(18, 9)], 0],
		['ten established accounts', [votes(18, 10)], 18],
		['thirty-nine new accounts', [votes(18, 0, 39)], 0],
		['nine established accounts and four new ones', [votes(18, 9, 4)], 18],
	])('%s', (_name, tallies, expected) => {
		expect(votedAgeLevel(tallies)).toBe(expected);
	});

	it('counts a vote for a higher level toward every lower one', () => {
		expect(votedAgeLevel([votes(18, 4), votes(16, 3), votes(12, 3)])).toBe(12);
	});
});
