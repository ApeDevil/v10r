import { apiCreated } from '#lib/server/http/response.ts';
import { qrSvg } from '#lib/server/pairing/index.ts';
import { startTransfer } from '#lib/server/showcases/cross-device/index.ts';
import type { StartedTransferView } from '#lib/showcases/cross-device/cross-device-view.ts';
import { crossDeviceRateLimit, requireDemoSession, transferAddress } from '../cross-device-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'start');
	if (limited) return limited;
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const started = await startTransfer(session, event.locals.clientIp);
	const view: StartedTransferView = {
		transferId: started.transferId,
		expiresAt: started.expiresAt.toISOString(),
		qrSvg: await qrSvg(transferAddress(event.locals.locale, started.handle)),
	};
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiCreated(view);
};
