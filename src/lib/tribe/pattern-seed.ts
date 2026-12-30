import type { TribeAction } from './action.ts';

export const PATTERN_SEED_TYPE = 'pattern';

export const PATTERN_SEED_ACTIONS = [
	'discussion',
	'rating',
	'follow',
	'reporting',
] as const satisfies readonly TribeAction[];
