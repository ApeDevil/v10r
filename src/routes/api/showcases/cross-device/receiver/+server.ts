import { apiError, apiNoContent, apiOk } from '#lib/server/http/response.ts';
import {
	claimTransfer,
	clearReceiverCookie,
	declineTransfer,
	readReceiverTransfer,
	setReceiverCookie,
} from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	currentDemoSession,
	readCrossDeviceBody,
	receiverClaimWire,
	receiverSecretOf,
	receiverWire,
	requestDeviceHint,
} from '../cross-device-request.ts';
import type { RequestHandler } from './$types';

const noTransfer = () => apiError(404, 'no_transfer', 'This browser is not part of a transfer.');

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const body = await readCrossDeviceBody(event);
	if (body instanceof Response) return body;
	const claim = await claimTransfer(
		body.handle,
		event.locals.clientIp,
		requestDeviceHint(event),
		await currentDemoSession(event),
	);
	if (!claim.ok) {
		return apiError(410, 'transfer_unavailable', 'This code was already used, cancelled or has expired.');
	}
	setReceiverCookie(event.cookies, claim.receiverSecret);
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(receiverClaimWire(claim.view, claim.matchCode));
};

export const GET: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'status');
	if (limited) return limited;
	const view = await readReceiverTransfer(receiverSecretOf(event), await currentDemoSession(event));
	if (!view) return noTransfer();
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(receiverWire(view));
};

export const DELETE: RequestHandler = async (event) => {
	const declined = await declineTransfer(receiverSecretOf(event));
	clearReceiverCookie(event.cookies);
	return declined ? apiNoContent() : noTransfer();
};
