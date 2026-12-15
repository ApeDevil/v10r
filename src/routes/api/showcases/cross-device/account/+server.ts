import { apiError, apiNoContent } from '#lib/server/http/response.ts';
import { clearDemoSessionCookie, endSession, startDemoAccount } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	replaceDemoSession,
	requestDeviceHint,
	requireDemoSession,
} from '../cross-device-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'start');
	if (limited) return limited;
	const started = await startDemoAccount(requestDeviceHint(event));
	if (!started.ok) return apiError(503, 'demo_capacity', 'The demo is full right now. Try again later.');
	await replaceDemoSession(event, started.session);
	return apiNoContent();
};

export const DELETE: RequestHandler = async (event) => {
	const { session } = await requireDemoSession(event);
	if (session) await endSession(session);
	clearDemoSessionCookie(event.cookies);
	return apiNoContent();
};
