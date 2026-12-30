import type { TribeAction } from './action.ts';
import type { PublicTribePost } from './discussion.ts';
import type { TribeOpening } from './opening.ts';
import type { TribeSeed } from './seed.ts';

export type SeedControlAction = Exclude<TribeAction, 'discussion'>;

export const SEED_CONTROL_ORDER: readonly SeedControlAction[] = ['rating', 'age', 'follow', 'reporting'];

export interface SeedControlProps {
	seed: TribeSeed;
	actions: readonly TribeAction[];
	opening: TribeOpening;
	refresh: () => Promise<void>;
}

export interface PostControlProps {
	seed: TribeSeed;
	post: PublicTribePost;
	refresh: () => Promise<void>;
}
