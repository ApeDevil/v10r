import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { fillEmptyGraph } from './seed';

export const REFILL_INTERVAL_MS = 60_000;

let lastAttemptAt = Number.NEGATIVE_INFINITY;
let filling: Promise<boolean> | null = null;

async function fill(): Promise<boolean> {
	try {
		await fillEmptyGraph();
		return true;
	} catch (err) {
		logRepeatedFailure('showcase-graph:refill', () => `[showcase-graph] refill failed: ${describeFailure(err)}`);
		return false;
	}
}

/**
 * Reads the demo graph, and when it holds nothing fills it from the seed and reads again. Views
 * on one instance share one attempt per interval, so an instance that cannot write does not try
 * for every visitor.
 */
export async function readFilledGraph<T>(
	read: () => Promise<T>,
	isEmpty: (result: T) => boolean,
	now = Date.now(),
): Promise<T> {
	const result = await read();
	if (!isEmpty(result)) return result;
	if (!filling) {
		if (now - lastAttemptAt < REFILL_INTERVAL_MS) return result;
		lastAttemptAt = now;
		filling = fill().finally(() => {
			filling = null;
		});
	}
	return (await filling) ? read() : result;
}
