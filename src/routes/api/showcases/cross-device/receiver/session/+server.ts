import { apiError, apiOk } from '#lib/server/http/response.ts';
import { clearReceiverCookie, redeemTransfer } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	receiverSecretOf,
	replaceDemoSession,
	requestDeviceHint,
} from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const redeemed = await redeemTransfer(receiverSecretOf(event), requestDeviceHint(event));
	if (!redeemed.ok) {
		return redeemed.reason === 'session-limit'
			? apiError(409, 'session_limit', 'This demo account has too many open sessions. Revoke one on the desktop.')
			: apiError(409, 'transfer_not_approved', 'This transfer is not approved, or was already used.');
	}
	clearReceiverCookie(event.cookies);
	await replaceDemoSession(event, redeemed.session);
	return apiOk({ accountLabel: redeemed.accountLabel });
};
