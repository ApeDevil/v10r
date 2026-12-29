import type { TribeSeed } from './seed.ts';

export const TRIBES_PER_ACCOUNT_PAGE = 20;

export interface JoinedTribe {
	seed: TribeSeed;
	link: { title: string; href: string } | null;
	joinedAt: string;
	lastActivityAt: string;
	hasNews: boolean;
	isFollowing: boolean;
}

export interface JoinedTribePage {
	tribes: JoinedTribe[];
	nextCursor: string | null;
}
