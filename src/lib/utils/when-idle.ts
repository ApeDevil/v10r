/** Runs `work` once the browser is idle, or after `latestMs` at most. Returns a cancel function. */
export function whenIdle(work: () => void, latestMs: number): () => void {
	// Missing in Safari, where a fixed wait stands in for it.
	if (typeof window.requestIdleCallback === 'function') {
		const handle = window.requestIdleCallback(work, { timeout: latestMs });
		return () => window.cancelIdleCallback(handle);
	}
	const handle = window.setTimeout(work, latestMs / 2);
	return () => window.clearTimeout(handle);
}
