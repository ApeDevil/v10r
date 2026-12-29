import type { TribePostStatus } from './discussion.ts';

export const MIN_STARS = 1;
export const MAX_STARS = 5;
export const CRITIQUE_MAX_LENGTH = 2000;
export const CRITIQUES_PER_PAGE = 20;

export interface PublicCritique {
	ratingId: string;
	authorName: string;
	isOwn: boolean;
	stars: number;
	critique: string | null;
	status: TribePostStatus;
	updatedAt: string;
}

export interface CritiquePage {
	critiques: PublicCritique[];
	nextCursor: string | null;
}

export function averageStars(totals: { ratingCount: number; ratingTotal: number }): number | null {
	return totals.ratingCount === 0 ? null : totals.ratingTotal / totals.ratingCount;
}
