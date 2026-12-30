import { APIError } from 'better-auth/api';
import type { DeviceSignInRedemptionWire } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { auth } from '#lib/server/auth/index.ts';
import { forwardSetCookies } from '#lib/server/auth/session.adapter.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { shownAddress } from '#lib/server/shown-address.ts';
import { browserSecretOf, clearBrowserSecretCookie, limitStep } from '../device-sign-in-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	if (event.locals.session) {
		return apiError(409, 'already_signed_in', 'This browser is already signed in.');
	}
	const limited = await limitStep(event);
	if (limited) return limited;
	let issued: Awaited<ReturnType<typeof issueSession>>;
	try {
		issued = await issueSession(event.request.headers, browserSecretOf(event) ?? '');
	} catch (error) {
		if (!(error instanceof APIError)) {
			return apiError(503, 'sign_in_failed', 'The sign-in could not be completed. Try again.');
		}
		clearBrowserSecretCookie(event);
		if (error.status === 'GONE') {
			return apiError(410, 'request_unavailable', 'This sign-in request is not approved, was used, or has expired.');
		}
		return apiError(403, 'sign_in_refused', 'This account cannot be signed in here.');
	}
	forwardSetCookies(issued.headers, event.cookies);
	clearBrowserSecretCookie(event);
	event.setHeaders({ 'cache-control': 'no-store' });
	const { name, email } = issued.response.account;
	return apiOk<DeviceSignInRedemptionWire>({ signedIn: true, account: { name, email: shownAddress(email) } });
};

function issueSession(headers: Headers, browserSecret: string) {
	return auth.api.issueDeviceSignInSession({ body: { browserSecret }, headers, returnHeaders: true });
}
