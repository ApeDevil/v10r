export interface SyntheticEvent {
	id: number;
	type: string;
	path: string;
	timestamp: string;
}

const PAGE_PATHS = ['/', '/pricing', '/docs', '/docs/api', '/blog', '/about', '/contact', '/signup'];

const EVENT_TYPES = ['pageview', 'pageview', 'pageview', 'pageview', 'action', 'action', 'timing'];

function pick<T>(items: readonly T[], random: () => number): T {
	return items[Math.floor(random() * items.length)];
}

export function syntheticEvent(id: number, random: () => number = Math.random): SyntheticEvent {
	return { id, type: pick(EVENT_TYPES, random), path: pick(PAGE_PATHS, random), timestamp: new Date().toISOString() };
}

export function syntheticSessionCount(random: () => number = Math.random): number {
	return Math.floor(random() * 15) + 5;
}

export function syntheticEventDelayMs(random: () => number = Math.random): number {
	return 1000 + random() * 4000;
}
