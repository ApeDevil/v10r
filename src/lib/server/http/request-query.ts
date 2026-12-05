import { building } from '$app/env';

/**
 * The query a load may read. While the build writes a page's file there is no request, and
 * SvelteKit refuses `url.searchParams` there: the file is the page with nothing asked.
 */
export function requestQuery(url: URL): URLSearchParams {
	return building ? new URLSearchParams() : url.searchParams;
}
