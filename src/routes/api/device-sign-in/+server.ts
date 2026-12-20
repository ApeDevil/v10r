import {
	DEVICE_SIGN_IN_APPROVAL_PATH,
	DEVICE_SIGN_IN_CODE_FRAGMENT_KEY,
	type StartedDeviceSignInWire,
} from '#lib/device-sign-in/device-sign-in-wire.ts';
import { cancelDeviceSignIn, readRequesterView, startDeviceSignIn } from '#lib/server/auth/device-sign-in.ts';
import { siteUrl } from '#lib/server/auth/index.ts';
import { apiError, apiNoContent, apiOk } from '#lib/server/http/response.ts';
import { qrSvg } from '#lib/server/pairing/qr.ts';
import type { RequestHandler } from './$types';
import {
	browserSecretOf,
	clearBrowserSecretCookie,
	limitStart,
	limitStep,
	noRequest,
	setBrowserSecretCookie,
	statusWire,
} from './device-sign-in-request.ts';

export const POST: RequestHandler = async (event) => {
	if (event.locals.session) {
		return apiError(409, 'already_signed_in', 'This browser is already signed in.');
	}
	const limited = await limitStart(event);
	if (limited) return limited;
	const started = await startDeviceSignIn(event.request.headers.get('user-agent') ?? '', browserSecretOf(event));
	if (!started.ok) return apiError(503, 'busy', 'Too many sign-in requests are open. Try again in a few minutes.');
	setBrowserSecretCookie(event, started.browserSecret);
	event.setHeaders({ 'cache-control': 'no-store' });
	const approvalAddress = `${siteUrl.origin}${DEVICE_SIGN_IN_APPROVAL_PATH}#${DEVICE_SIGN_IN_CODE_FRAGMENT_KEY}=${started.code}`;
	return apiOk<StartedDeviceSignInWire>({
		code: started.code,
		expiresAt: started.expiresAt.toISOString(),
		approvalAddress,
		qrSvg: await qrSvg(approvalAddress),
	});
};

export const GET: RequestHandler = async (event) => {
	const limited = await limitStep(event);
	if (limited) return limited;
	const view = await readRequesterView(browserSecretOf(event));
	if (!view) return noRequest();
	event.setHeaders({ 'cache-control': 'no-store' });
	return apiOk(statusWire(view));
};

export const DELETE: RequestHandler = async (event) => {
	const limited = await limitStep(event);
	if (limited) return limited;
	const cancelled = await cancelDeviceSignIn(browserSecretOf(event));
	clearBrowserSecretCookie(event);
	return cancelled ? apiNoContent() : noRequest();
};
