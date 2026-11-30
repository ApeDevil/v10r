import type { HandleServerError } from '@sveltejs/kit/hooks';
import { errorDiagnostic, stackFrames } from '#lib/server/errors/index.ts';

/**
 * The server `handleError` hook: give an UNEXPECTED error an `errorId` and log it once.
 *
 * SvelteKit 3 passes every error except redirects through this hook and says which kind it is.
 * Only `unknown` is a fault in our code: `app` errors are thrown on purpose with `error()` (a
 * 403 from a guard, a 404 for a missing post), `validation` errors are bad remote-function
 * input, and `framework` errors are SvelteKit's own responses (an unmatched route's 404, a
 * 405). Before SvelteKit 3 the hook never saw `app` errors at all; logging them now would put
 * every intended 404 into the error log with an id nobody needs.
 *
 * The log line is the error's safe diagnostic and its stack FRAMES, never its message: an
 * unexpected error can be a provider's, a driver's or a peer's, whose text may echo a credential
 * or a query's parameters. The frames say where; the errorId joins the user's report to the line.
 *
 * Returning nothing keeps SvelteKit's defaults: the `error()` body for `app` errors, the safe
 * status and message otherwise. An unmatched route says "Page not found", as it always has.
 */
export const reportServerError: HandleServerError = ({ kind, error, event }) => {
	if (kind === 'framework') {
		// 404s from unknown routes — no errorId needed
		if (error.status === 404 && event.route.id === null) return { message: 'Page not found' };
		// SvelteKit's own response text ("Method not allowed"): ours, not an external error's.
		return logged(error.status, null, event, error.message);
	}
	if (kind === 'unknown') return logged(500, error, event);
	return undefined;
};

function logged(
	status: number,
	error: unknown,
	event: Parameters<HandleServerError>[0]['event'],
	frameworkMessage?: string,
) {
	const errorId = crypto.randomUUID();
	console.error(
		JSON.stringify({
			errorId,
			requestId: event.locals.requestId,
			status,
			path: event.url.pathname,
			route: event.route.id,
			...(frameworkMessage === undefined ? {} : { message: frameworkMessage }),
			...(error === null ? {} : { error: errorDiagnostic(error), stack: stackFrames(error) }),
		}),
	);
	return { errorId };
}
