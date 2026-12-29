import type { AgeLevel, VotableAgeLevel } from './age.ts';
import type { TribePostPage } from './discussion.ts';

export interface TribeSummary {
	memberCount: number;
	postCount: number;
	ratingCount: number;
	averageStars: number | null;
	communityAgeLevel: AgeLevel;
	lastActivityAt: string;
}

export interface TribeViewer {
	isMember: boolean;
	isFollowing: boolean;
	stars: number | null;
	ageVote: VotableAgeLevel | null;
}

export interface TribeOpening {
	summary: TribeSummary | null;
	viewer: TribeViewer | null;
	discussion: TribePostPage | null;
}
