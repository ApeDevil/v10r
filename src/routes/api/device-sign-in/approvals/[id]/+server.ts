import type { DeviceSignInDecisionWire } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { decideDeviceSignIn } from '#lib/server/auth/device-sign-in.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { approverOf, limitStep, readDeviceSignInBody } from '../../device-sign-in-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const guard = guardApiUser(event.locals);
	if ('error' in guard) return guard.error;
	const limited = await limitStep(event);
	if (limited) return limited;
	const body = await readDeviceSignInBody(event);
	if (body instanceof Response) return body;
	if (body.decision !== 'approve' && body.decision !== 'deny') {
		return apiError(400, 'invalid_decision', 'The decision must be approve or deny.');
	}
	const approver = await approverOf(event.locals);
	if (!approver) return apiError(401, 'unauthorized', 'Sign in first.');
	const decided = await decideDeviceSignIn(approver, event.params.id, body.decision);
	switch (decided.outcome) {
		case 'approved':
		case 'denied':
			return apiOk<DeviceSignInDecisionWire>({ stage: decided.outcome });
		case 'verification-required':
			return apiError(403, 'fresh_verification_required', 'Verify it is you again before approving a sign-in.');
		case 'limit-reached':
			return apiError(429, 'daily_limit', 'This account approved the most sign-ins allowed today.');
		case 'unavailable':
			return apiError(404, 'request_unavailable', 'This sign-in request is no longer waiting for you.');
	}
};
