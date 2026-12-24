/**
 * A page served as a file never changes within one deployment, yet the router asks the network for
 * its data again on every return: one round trip per Back, per Forward and per repeated visit.
 * Once this tab has the file, the browser's own HTTP cache answers instead (`force-cache`).
 *
 * Only the addresses are kept here, never a payload, and only until the public layout goes away:
 * a new document may belong to a newer deployment and asks the network first.
 */
import { dataPreloadIsFile } from './preload-policy.ts';

const DATA_SUFFIX = '/__data.json';

function pageOfData(input: RequestInfo | URL): URL | null {
	const url = new URL(input instanceof Request ? input.url : input, document.baseURI);
	if (url.origin !== location.origin || !url.pathname.endsWith(DATA_SUFFIX)) return null;
	url.pathname = url.pathname.slice(0, -DATA_SUFFIX.length) || '/';
	return url;
}

function answeredByFile(response: Response): boolean {
	return response.ok && !/no-store|private/.test(response.headers.get('cache-control') ?? '');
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
