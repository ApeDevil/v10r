export const TRIBE_POST_STATUSES = ['visible', 'hidden', 'removed'] as const;

export type TribePostStatus = (typeof TRIBE_POST_STATUSES)[number];

export const TRIBE_POST_MAX_LENGTH = 4000;
export const TRIBE_POSTS_PER_PAGE = 20;
export const TRIBE_COUNTS_PER_REQUEST = 50;

export interface PublicTribePost {
	id: string;
	authorName: string;
	isOwn: boolean;
	body: string | null;
	status: TribePostStatus;
	createdAt: string;
	editedAt: string | null;
}

export interface TribePostPage {
	posts: PublicTribePost[];
	nextCursor: string | null;
}
