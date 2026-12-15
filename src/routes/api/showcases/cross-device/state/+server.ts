import { apiOk } from '#lib/server/http/response.ts';
import { describeDemoAccount } from '#lib/server/showcases/cross-device/index.ts';
import type { CrossDeviceStateView } from '#lib/showcases/cross-device/cross-device-view.ts';
import { accountWire, crossDeviceRateLimit, demoPasskeyParty, requireDemoSession } from '../cross-device-request.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'status');
	if (limited) return limited;
	event.setHeaders({ 'cache-control': 'no-store' });
	const { session } = await requireDemoSession(event);
	const view: CrossDeviceStateView = {
		passkeysAvailable: demoPasskeyParty() !== null,
		account: session ? accountWire(await describeDemoAccount(session)) : null,
	};
	return apiOk(view);
};
