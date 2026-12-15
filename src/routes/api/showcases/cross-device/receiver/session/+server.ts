import { apiError, apiOk } from '#lib/server/http/response.ts';
import { clearReceiverCookie, redeemTransfer, setDemoSessionCookie } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	currentDemoSession,
	readCrossDeviceBody,
	receiverSecretOf,
	requestDeviceHint,
} from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

const REFUSALS = {
	unavailable: [409, 'transfer_not_approved', 'This transfer is not approved, or was already used.'],
	'session-limit': [409, 'session_limit', 'This demo account has too many open sessions. Revoke one on the desktop.'],
	'consent-required': [400, 'consent_required', 'Confirm the account on this phone first.'],
	'consent-stale': [
		409,
		'consent_stale',
		'This phone changed since you confirmed. Check the account and confirm again.',
	],
} as const;

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const body = await readCrossDeviceBody(event);
	if (body instanceof Response) return body;
	const redeemed = await redeemTransfer(
		receiverSecretOf(event),
		body.consent,
		await currentDemoSession(event),
		requestDeviceHint(event),
	);
	if (!redeemed.ok) {
		const [status, code, message] = REFUSALS[redeemed.reason];
		return apiError(status, code, message);
	}
	clearReceiverCookie(event.cookies);
	setDemoSessionCookie(event.cookies, redeemed.session.token, redeemed.session.expiresAt);
	return apiOk({ accountLabel: redeemed.accountLabel });
};
