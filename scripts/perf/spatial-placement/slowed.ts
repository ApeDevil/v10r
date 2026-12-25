/**
 * Chrome's processor slowdown reaches the page's main thread and none of its workers. A worker on a slow phone is slow
 * too, so the fixture's worker waits after each piece of work until it has taken `slowdown` times as long.
 */
export function slowedBy<T>(slowdown: number, work: () => T): { result: T; ms: number } {
	const started = performance.now();
	const result = work();
	const until = started + (performance.now() - started) * slowdown;
	while (performance.now() < until);
	return { result, ms: performance.now() - started };
}
