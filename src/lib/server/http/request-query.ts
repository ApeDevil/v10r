import { building } from '$app/env';
import { FILE_QUERY_HEADER } from './static-delivery.ts';

/**
 * The query a load may read. While the build writes a page's file there is no request, and
 * SvelteKit refuses `url.searchParams` there: the file is the page with nothing asked, or with
 * the one request state the build writes it for.
 *
 * The browser loads a page's data again on a change of address only if the load read the address.
 * A file's load cannot read the query, so it reads the address instead: without that, a link from
 * a file that changes only the query (a perspective, a filter, a settled condition) changed the
 * address and left the page as it was.
 */
export function requestQuery({ url, request }: { url: URL; request: Request }): URLSearchParams {
	if (!building) return url.searchParams;
	void url.href;
	return new URLSearchParams(request.headers.get(FILE_QUERY_HEADER) ?? '');
}
