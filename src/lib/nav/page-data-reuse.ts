import { dataPreloadIsFile } from './preload-policy.ts';

export const REMEMBERED_PAGES = 200;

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
		if (answeredByFile(response)) {
			if (downloaded.size === REMEMBERED_PAGES) downloaded.clear();
			downloaded.add(page.href);
		}
		return response;
	};
	window.fetch = reuse;
	return () => {
		downloaded.clear();
		if (window.fetch === reuse) window.fetch = network;
	};
}
