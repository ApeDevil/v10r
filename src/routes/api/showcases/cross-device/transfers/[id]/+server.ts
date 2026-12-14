import { apiError, apiNoContent, apiOk } from '#lib/server/http/response.ts';
import { approveTransfer, cancelTransfer, readInitiatorTransfer } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	initiatorWire,
	readCrossDeviceBody,
	requireDemoSession,
} from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

const notFound = () => apiError(404, 'transfer_not_found', 'No such transfer for this browser.');

export const GET: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'status');
	if (limited) return limited;
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const view = await readInitiatorTransfer(session, event.params.id);
	if (!view) return notFound();
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(initiatorWire(view));
};

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const body = await readCrossDeviceBody(event);
	if (body instanceof Response) return body;
	const approval = await approveTransfer(session, event.params.id, body.choice);
	if (approval.outcome === 'unavailable') {
		return apiError(409, 'transfer_closed', 'This request is no longer waiting for approval.');
	}
	return apiOk(approval);
};

export const DELETE: RequestHandler = async (event) => {
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	return (await cancelTransfer(session, event.params.id)) ? apiNoContent() : notFound();
};
