import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { apiError, apiNoContent, apiOk } from '#lib/server/http/response.ts';
import { beginPasskeyRegistration, finishPasskeyRegistration } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	demoPasskeyParty,
	readCrossDeviceBody,
	requireDemoSession,
} from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

const unavailable = () => apiError(404, 'passkeys_unavailable', 'Passkeys are not available on this deployment.');

export const GET: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const party = demoPasskeyParty();
	if (!party) return unavailable();
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const placement = event.url.searchParams.get('placement') === 'phone' ? 'phone' : 'this-device';
	const ceremony = await beginPasskeyRegistration(session, placement, party);
	if (!ceremony.ok) return apiError(409, 'passkey_limit', 'This demo account already holds its maximum of passkeys.');
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk({ challengeId: ceremony.challengeId, options: ceremony.options });
};

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const party = demoPasskeyParty();
	if (!party) return unavailable();
	const { session, refusal } = await requireDemoSession(event);
	if (!session) return refusal;
	const body = await readCrossDeviceBody(event);
	if (body instanceof Response) return body;
	const finished = await finishPasskeyRegistration(
		session,
		body.challengeId,
		body.response as RegistrationResponseJSON,
		party,
	);
	if (!finished.ok) return apiError(400, 'passkey_not_registered', 'The passkey could not be verified. Start again.');
	return apiNoContent();
};
