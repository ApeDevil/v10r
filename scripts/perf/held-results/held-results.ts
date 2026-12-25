export type HeldBy = 'gate' | 'on demand' | 'advisory';

export interface HeldResult {
	goal: number;
	discipline: string;
	result: string;
	heldBy: HeldBy;
	guards: string[];
	reason?: string;
}

export interface CountLimit {
	unit: string;
	/** `most`: more is a regression. `least`: fewer is. */
	bound: 'most' | 'least';
	limit: number;
	before: number;
	accepted: number;
}

export function breaksLimit({ bound, limit }: CountLimit, value: number): boolean {
	if (!Number.isFinite(value)) throw new Error('a count that was not measured cannot pass');
	return bound === 'most' ? value > limit : value < limit;
}

const RUN_BY_VITEST = [/^(src|pattern-library)\/.+\.test\.ts$/, /^scripts\/(build|cost|perf|afs)\/.+\.test\.ts$/];
const SEPARATE_LANE = /\.(neo4j|redis)\.test\.ts$/;
const SWITCHED_OFF = /\b(?:describe|it|test)\.(?:skip|only|todo)\(/;

/** What keeps a result from being held: `read` answers a file's text, or null when it is gone. */
export function guardProblems(
	{ goal, heldBy, guards, reason }: HeldResult,
	read: (path: string) => string | null,
	gateCommands: string,
): string[] {
	const problems: string[] = [];
	if (heldBy === 'gate' && guards.length === 0) problems.push(`#${goal}: a gate without a guard`);
	if (heldBy !== 'gate' && !reason) problems.push(`#${goal}: ${heldBy} without a reason`);
	for (const guard of guards) {
		const text = read(guard);
		if (text === null) problems.push(`#${goal}: ${guard} is gone`);
		else if (heldBy === 'gate') {
			const tested = RUN_BY_VITEST.some((pattern) => pattern.test(guard)) && !SEPARATE_LANE.test(guard);
			if (!tested && !gateCommands.includes(guard)) problems.push(`#${goal}: no gate runs ${guard}`);
			if (tested && SWITCHED_OFF.test(text)) problems.push(`#${goal}: ${guard} is switched off in part`);
		}
	}
	return problems;
}
