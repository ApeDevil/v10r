/** Rejects as soon as the signal aborts, also when the work itself never notices. */
export function untilAborted<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const abort = () => reject(signal.reason);
		if (signal.aborted) abort();
		else signal.addEventListener('abort', abort, { once: true });
		work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
	});
}
