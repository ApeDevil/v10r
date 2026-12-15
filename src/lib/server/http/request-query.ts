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
 *
 * A page that reads the rest of its query in the browser names the parameters its load answers
 * (`answers`): only those are read, so a change of any other leaves the page's data as it is and
 * costs no request.
 */
export function requestQuery(
	{ url, request }: { url: URL; request: Request },
	answers?: readonly string[],
): URLSearchParams {
	if (!building) return answers ? only(url.searchParams, answers) : url.searchParams;
	if (!answers) void url.href;
	const written = new URLSearchParams(request.headers.get(FILE_QUERY_HEADER) ?? '');
	return answers ? only(written, answers) : written;
}

function only(query: URLSearchParams, answers: readonly string[]): URLSearchParams {
	const kept = new URLSearchParams();
	for (const key of answers) for (const value of query.getAll(key)) kept.append(key, value);
	return kept;
}
