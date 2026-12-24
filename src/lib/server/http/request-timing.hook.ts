import type { Handle } from '@sveltejs/kit/hooks';
import { startRequestTiming, toServerTimingHeader } from './request-timing.ts';

type IsAdmin = (userId: string | null | undefined) => boolean;

/**
 * A handler further down may answer before the session and the paired device are read (a redirect,
 * a refusal, `/api/auth/*`). The caller is then unidentified, and an unidentified caller gets the total.
 */
function seesInternals(locals: App.Locals, isAdmin: IsAdmin): boolean {
	return isAdmin(locals.user?.id) || Boolean(locals.debugOwnerId);
}

/** A shared cache replays the headers it stored to everyone, whoever caused them. */
function storedForEveryone(response: Response): boolean {
	return /\b(public|s-maxage)\b/.test(response.headers.get('Cache-Control') ?? '');
}

export const timeRequestsFor =
	(isAdmin: IsAdmin): Handle =>
	async ({ event, resolve }) => {
		const timing = startRequestTiming();
		event.locals.timing = timing;
		event.locals.requestId = crypto.randomUUID();

		const response = await resolve(event);

		// `Response.redirect()` has immutable headers; instrumentation must not turn it into a 500.
		try {
			const detail = seesInternals(event.locals, isAdmin) && !storedForEveryone(response);
			const header = toServerTimingHeader(timing, { detail });
			const queries = detail && event.locals.queries ? `, db_queries;desc="${event.locals.queries.count}"` : '';
			if (header) response.headers.set('Server-Timing', header + queries);
		} catch {}

		return response;
	};
