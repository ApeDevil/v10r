import { AGE_LEVELS, type AgeLevel, type VotableAgeLevel } from '#lib/tribe/age.ts';

export const NEW_ACCOUNT_DAYS = 30;
export const ESTABLISHED_VOTE_WEIGHT = 4;
export const NEW_ACCOUNT_VOTE_WEIGHT = 1;
export const RAISE_WEIGHT = 40;

export interface AgeVoteTally {
	ageLevel: VotableAgeLevel;
	establishedVotes: number;
	newAccountVotes: number;
}

export function votedAgeLevel(tallies: readonly AgeVoteTally[]): AgeLevel {
	const weightFor = (level: AgeLevel) =>
		tallies
			.filter(({ ageLevel }) => ageLevel >= level)
			.reduce(
				(weight, { establishedVotes, newAccountVotes }) =>
					weight + establishedVotes * ESTABLISHED_VOTE_WEIGHT + newAccountVotes * NEW_ACCOUNT_VOTE_WEIGHT,
				0,
			);
	return AGE_LEVELS.findLast((level) => level > 0 && weightFor(level) >= RAISE_WEIGHT) ?? 0;
}
