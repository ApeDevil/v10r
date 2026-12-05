import type { Handle } from '@sveltejs/kit/hooks';
import { isBot, isBrowserNavigation } from '#lib/analytics/collect-policy.ts';
import { sanitizeInternalPath } from '#lib/utils/safe-path.ts';
import { building } from '$app/env';
import { crawlableAddress, hasCrawlableAddress } from './crawlable-address.ts';

/**
 * Crawlable address — a non-interactive client gets a public page only on the address the route
 * lists for it (`crawlable-address.ts`).
 *
 * Runs before anything that costs: no style, session, consent or render work is spent on an
 * address a crawler made by following state links. A browser navigation and a client-side data
 * request pass untouched, so a shared link still opens the state it names. 302, never 308: the
 * test for "non-interactive" is a header shape, and a browser misjudged by it must not cache
 * the loss of its query.
 */
export const crawlableAddressOnly: Handle = ({ event, resolve }) => {
	const { method, headers } = event.request;
	if ((method !== 'GET' && method !== 'HEAD') || event.isDataRequest || event.isSubRequest || building) {
		return resolve(event);
	}
	if (!hasCrawlableAddress(event.route.id)) return resolve(event);
	if (!isBot(headers.get('user-agent') ?? '') && isBrowserNavigation(headers)) return resolve(event);
	const address = crawlableAddress(event.route.id, event.url);
	const safe = address && sanitizeInternalPath(address);
	if (!safe) return resolve(event);
	return new Response(null, { status: 302, headers: { Location: safe, 'Cache-Control': 'private, no-store' } });
};
