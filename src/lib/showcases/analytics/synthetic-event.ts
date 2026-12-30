export interface SyntheticEvent {
	id: number;
	type: string;
	path: string;
	timestamp: string;
}

const PAGE_PATHS = [
	'/',
	'/showcases',
	'/docs',
	'/docs/pattern-library',
	'/blog',
	'/foundation',
	'/studio',
	'/trends',
	'/workflows',
];

const EVENT_TYPES = ['pageview', 'pageview', 'pageview', 'pageview', 'action', 'action', 'timing'];

function pick<T>(items: readonly T[], random: () => number): T {
	return items[Math.floor(random() * items.length)];
}

export function syntheticEvent(id: number, random: () => number = Math.random, at = Date.now()): SyntheticEvent {
	return {
		id,
		type: pick(EVENT_TYPES, random),
		path: pick(PAGE_PATHS, random),
		timestamp: new Date(at).toISOString(),
	};
}

/** Example events per minute, oldest minute first; the last one is the minute that is running. */
const EVENTS_PER_MINUTE = [1, 2, 1, 3, 2, 2, 1, 3, 2, 1];

/** A feed that already ran for ten minutes, so a visitor does not meet an empty page: newest event first. */
export function syntheticHistory(now = Date.now(), random: () => number = Math.random) {
	const events = EVENTS_PER_MINUTE.flatMap((count, minute) =>
		Array.from({ length: count }, (_, index) => {
			const minutesAgo = EVENTS_PER_MINUTE.length - 1 - minute + 1 - (index + 1) / (count + 1);
			return syntheticEvent(0, random, now - minutesAgo * 60_000);
		}),
	);
	return { minuteBuckets: [...EVENTS_PER_MINUTE], events: events.reverse() };
}

export function syntheticSessionCount(random: () => number = Math.random): number {
	return Math.floor(random() * 15) + 5;
}

export function syntheticEventDelayMs(random: () => number = Math.random): number {
	return 1000 + random() * 4000;
}
