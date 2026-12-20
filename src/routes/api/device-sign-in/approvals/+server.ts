import { enterSignInCode } from '#lib/server/auth/device-sign-in.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { approvalWire, approverOf, limitCodeEntry, readDeviceSignInBody } from '../device-sign-in-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const guard = guardApiUser(event.locals);
	if ('error' in guard) return guard.error;
	const limited = await limitCodeEntry(guard.user.id);
	if (limited) return limited;
	const body = await readDeviceSignInBody(event);
	if (body instanceof Response) return body;
	const approver = await approverOf(event.locals);
	if (!approver) return apiError(401, 'unauthorized', 'Sign in first.');
	const entry = await enterSignInCode(approver, body.code);
	if (!entry.ok) return apiError(404, 'code_unavailable', 'No open sign-in request has this code.');
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(approvalWire(entry.view));
};
