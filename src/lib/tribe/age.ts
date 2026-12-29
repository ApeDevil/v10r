export const AGE_LEVELS = [0, 6, 12, 16, 18] as const;

export type AgeLevel = (typeof AGE_LEVELS)[number];

export const VOTABLE_AGE_LEVELS = [6, 12, 16, 18] as const satisfies readonly AgeLevel[];

export type VotableAgeLevel = (typeof VOTABLE_AGE_LEVELS)[number];

export function effectiveAgeLevel(authorLevel: AgeLevel, communityLevel: AgeLevel): AgeLevel {
	return authorLevel > communityLevel ? authorLevel : communityLevel;
}
