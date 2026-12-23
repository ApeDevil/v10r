/**
 * `/api/experiences/round/<r0…r5|clear>?return=/path` — pin the experimental round the
 * portable-experience pages render under, for this browser session only, then go back.
 *
 * The round is a presentation switch for testing (which exposures a page offers), never a grant:
 * every exposure stays public and read-only whatever is pinned. Session cookie, `HttpOnly`,
 * `SameSite=Lax`; `return` must be a site path (`/…`, never `//…`), anything else goes to the lab.
 */
import { redirect } from '@sveltejs/kit';
import { parseRound, ROUND_COOKIE } from '#lib/experiences/experiment-rounds.ts';
import { apiError } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

const LAB = '/showcases/experiences';

/** A same-site path to return to; the lab when the value is anything else. */
function safeReturn(value: string | null): string {
	if (!value || value.length > 2048 || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
		return LAB;
	}
	return value;
}

export const GET: RequestHandler = ({ params, url, cookies }) => {
	const back = safeReturn(url.searchParams.get('return'));
	if (params.round === 'clear') {
		cookies.delete(ROUND_COOKIE, { path: '/' });
		redirect(303, back);
	}
	const round = parseRound(params.round);
	if (!round) return apiError(400, 'unknown_round', 'Unknown round: use r0, r1, r2, r3, r4, r5 or clear.');
	cookies.set(ROUND_COOKIE, round, { path: '/', httpOnly: true, sameSite: 'lax' });
	redirect(303, back);
};
