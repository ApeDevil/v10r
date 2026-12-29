export const TRIBE_ACTIONS = ['discussion', 'rating', 'age', 'reporting', 'follow'] as const;

export type TribeAction = (typeof TRIBE_ACTIONS)[number];
