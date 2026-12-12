/** The same-origin page a beacon came from, read from the `Referer` the browser adds by itself, or null. */
export function landedPath(referer: string | null, origin: string): string | null {
	if (!referer) return null;
	try {
		const from = new URL(referer);
		return from.origin === origin ? from.pathname : null;
	} catch {
		return null;
	}
}
