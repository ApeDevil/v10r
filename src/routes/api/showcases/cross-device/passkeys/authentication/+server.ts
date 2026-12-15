import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { beginPasskeySignIn, finishPasskeySignIn } from '#lib/server/showcases/cross-device/index.ts';
import {
	crossDeviceRateLimit,
	demoPasskeyParty,
	readCrossDeviceBody,
	replaceDemoSession,
	requestDeviceHint,
} from '../../cross-device-request.ts';
import type { RequestHandler } from './$types';

const unavailable = () => apiError(404, 'passkeys_unavailable', 'Passkeys are not available on this deployment.');

const REFUSALS = {
	unavailable: [400, 'ceremony_expired', 'The sign-in request expired or was already used. Start again.'],
	'unknown-passkey': [
		404,
		'unknown_passkey',
		'That passkey does not belong to a live demo account. Demo accounts and their passkeys expire after two hours.',
	],
	'not-verified': [400, 'passkey_not_verified', 'The passkey answer could not be verified.'],
	'session-limit': [409, 'session_limit', 'This demo account has too many open sessions. Revoke one first.'],
	'passkey-limit': [409, 'passkey_limit', 'This demo account already holds its maximum of passkeys.'],
} as const;

export const GET: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const party = demoPasskeyParty();
	if (!party) return unavailable();
	const placement = event.url.searchParams.get('placement') === 'phone' ? 'phone' : null;
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(await beginPasskeySignIn(placement, party));
};

export const POST: RequestHandler = async (event) => {
	const limited = await crossDeviceRateLimit(event, 'ceremony');
	if (limited) return limited;
	const party = demoPasskeyParty();
	if (!party) return unavailable();
	const body = await readCrossDeviceBody(event);
	if (body instanceof Response) return body;
	const signIn = await finishPasskeySignIn(
		body.challengeId,
		body.response as AuthenticationResponseJSON,
		party,
		requestDeviceHint(event),
	);
	if (!signIn.ok) {
		const [status, code, message] = REFUSALS[signIn.reason];
		return apiError(status, code, message);
	}
	await replaceDemoSession(event, signIn.session);
	return apiOk({ accountLabel: signIn.accountLabel, authenticatorAttachment: signIn.authenticatorAttachment });
};
