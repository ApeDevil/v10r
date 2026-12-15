import { apiError, apiNoContent } from '#lib/server/http/response.ts';
import { revokeSiblingSession } from '#lib/server/showcases/cross-device/index.ts';
import { crossDeviceRateLimit, requireDemoSession } from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const outcome = await revokeSiblingSession(session, event.params.id);
	if (outcome === 'own-session') return apiError(409, 'own_session', 'Sign out to end this browser’s session.');
	if (outcome === 'not-found') return apiError(404, 'session_not_found', 'No such session on this demo account.');
	return apiNoContent();
};
