/**
 * A page served as a file never changes within one deployment, yet the router asks the network for
 * its data again on every return: one round trip per Back, per Forward and per repeated visit.
 * Once this tab has the file, the browser's own HTTP cache answers instead (`force-cache`).
 *
 * Only the addresses are kept here, never a payload, and only until the public layout goes away:
 * a new document may belong to a newer deployment and asks the network first.
 */
import { dataPreloadIsFile } from './preload-policy.ts';

function pageOfData(input: RequestInfo | URL): URL | null {
	const [page, query] = String(input).split('/__data.json');
	return query === undefined || !`${page}/`.startsWith(`${location.origin}/`) ? null : new URL(`${page}/${query}`);
}

function answeredByFile({ ok, headers }: Response): boolean {
	return ok && !/no-store|private/.test(headers.get('cache-control') ?? '');
}

export function reusePageData(): () => void {
	const network = window.fetch;
	const downloaded = new Set<string>();
	const reuse: typeof fetch = async (input, init) => {
		const page = pageOfData(input);
		if (!page || !dataPreloadIsFile(page, document.cookie)) return network(input, init);
		if (downloaded.has(page.href)) return network(input, { ...init, cache: 'force-cache' });
		const response = await network(input, init);
		if (answeredByFile(response)) downloaded.add(page.href);
		return response;
	};
	window.fetch = reuse;
	return () => {
		downloaded.clear();
		if (window.fetch === reuse) window.fetch = network;
	};
}
