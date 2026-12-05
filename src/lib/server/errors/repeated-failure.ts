/**
 * Repeated failure: a failure that can happen on every request is logged once per instance per
 * minute, with the number of times it was not logged.
 *
 * When a dependency is down (Redis over its quota, Neon unreachable) every request that touches it
 * fails the same way. A line per request is a log flood exactly when the site is under the most
 * load, and where log volume is metered it is a second bill for the same outage
 * (docs/stack/ops/cost-safety.md, rule 7). One line a minute says the same thing.
 *
 * Counted in this process: a shared counter would be one more call to the service that is down.
 */

/** How long one channel stays quiet after it logged. */
export const REPEATED_FAILURE_INTERVAL_MS = 60_000;

/** Channels are fixed strings in code; the cap only keeps a mistake from growing without end. */
const MAX_CHANNELS = 200;

const channels = new Map<string, { loggedAt: number; suppressed: number }>();

/**
 * Log `describe()` on `channel` unless the channel logged within the interval. `describe` runs only
 * when a line is written, so a suppressed failure costs a map lookup. Returns whether it logged.
 */
export function logRepeatedFailure(channel: string, describe: () => string, now: number = Date.now()): boolean {
	const seen = channels.get(channel);
	if (seen && now - seen.loggedAt < REPEATED_FAILURE_INTERVAL_MS) {
		seen.suppressed++;
		return false;
	}
	const suppressed = seen?.suppressed ?? 0;
	channels.delete(channel);
	channels.set(channel, { loggedAt: now, suppressed: 0 });
	while (channels.size > MAX_CHANNELS) {
		const oldest = channels.keys().next();
		if (oldest.done) break;
		channels.delete(oldest.value);
	}
	console.error(`${describe()}${suppressed > 0 ? ` (${suppressed} more since the last line)` : ''}`);
	return true;
}

/** Tests only: forget every channel. */
export function resetRepeatedFailures(): void {
	channels.clear();
}
