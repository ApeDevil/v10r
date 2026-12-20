import type { DeviceSignInRedemptionWire } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { readRequesterView, recordIssuedSession, redeemDeviceSignIn } from '#lib/server/auth/device-sign-in.ts';
import { auth } from '#lib/server/auth/index.ts';
import { forwardSetCookies } from '#lib/server/auth/session.adapter.ts';
import { clearStepUp } from '#lib/server/auth/step-up.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { browserSecretOf, clearBrowserSecretCookie, limitStep } from '../device-sign-in-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	if (event.locals.session) {
		return apiError(409, 'already_signed_in', 'This browser is already signed in.');
	}
	const limited = await limitStep(event);
	if (limited) return limited;
	const secret = browserSecretOf(event);
	const redeemed = await redeemDeviceSignIn(secret);
	if (!redeemed.ok) {
		return apiError(410, 'request_unavailable', 'This sign-in request is not approved, was used, or has expired.');
	}
	let issued: { headers: Headers; response: { sessionId: string } };
	try {
		issued = await auth.api.issueDeviceSignInSession({
			body: { userId: redeemed.userId },
			headers: event.request.headers,
			returnHeaders: true,
		});
	} catch {
		clearBrowserSecretCookie(event);
		return apiError(403, 'sign_in_refused', 'This account cannot be signed in here.');
	}
	forwardSetCookies(issued.headers, event.cookies);
	await recordIssuedSession(redeemed.requestId, issued.response.sessionId);
	await clearStepUp(redeemed.userId);
	const view = await readRequesterView(secret);
	clearBrowserSecretCookie(event);
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk<DeviceSignInRedemptionWire>({
		signedIn: true,
		account: view?.approvingAccount ?? { name: '', email: '' },
	});
};
