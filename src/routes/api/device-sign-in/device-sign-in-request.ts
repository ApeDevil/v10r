import type { RequestEvent } from '@sveltejs/kit';
import {
	DEVICE_SIGN_IN_API,
	type DeviceSignInApprovalWire,
	type DeviceSignInStatusWire,
} from '#lib/device-sign-in/device-sign-in-wire.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import {
	DEVICE_SIGN_IN_CODE_ENTRY_LIMIT,
	DEVICE_SIGN_IN_START_LIMIT,
	DEVICE_SIGN_IN_STEP_LIMIT,
	DEVICE_SIGN_IN_TTL_MS,
} from '#lib/server/auth/config.ts';
import type { ApproverView, DeviceSignInApprover, RequesterView } from '#lib/server/auth/device-sign-in.ts';
import { isSessionFreshlyAuthenticated } from '#lib/server/auth/step-up.ts';
import { readJsonBounded } from '#lib/server/http/body.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { isAdmin } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError } from '#lib/server/http/response.ts';
import { shownAddress } from '#lib/server/shown-address.ts';
import { dev } from '$app/env';

export const DEVICE_SIGN_IN_COOKIE = 'v10r_device_sign_in';
const BODY_BYTES = 4 * 1024;

const startLimiter = createLimiter(
	'rl:device-sign-in:start',
	DEVICE_SIGN_IN_START_LIMIT.max,
	DEVICE_SIGN_IN_START_LIMIT.window,
);
const stepLimiter = createLimiter(
	'rl:device-sign-in:step',
	DEVICE_SIGN_IN_STEP_LIMIT.max,
	DEVICE_SIGN_IN_STEP_LIMIT.window,
);
const codeEntryLimiter = createLimiter(
	'rl:device-sign-in:code',
	DEVICE_SIGN_IN_CODE_ENTRY_LIMIT.max,
	DEVICE_SIGN_IN_CODE_ENTRY_LIMIT.window,
	{ onTimeout: 'closed' },
);

export async function limitStart(event: RequestEvent): Promise<Response | null> {
	const { success, reset } = await startLimiter.limit(ipLimitKey(getClientIp(event)));
	return success ? null : rateLimitResponse(reset);
}

export async function limitStep(event: RequestEvent): Promise<Response | null> {
	const { success, reset } = await stepLimiter.limit(ipLimitKey(getClientIp(event)));
	return success ? null : rateLimitResponse(reset);
}

export async function limitCodeEntry(userId: string): Promise<Response | null> {
	const { success, reset } = await codeEntryLimiter.limit(userId);
	return success ? null : rateLimitResponse(reset);
}

export function browserSecretOf(event: RequestEvent): string | undefined {
	return event.cookies.get(DEVICE_SIGN_IN_COOKIE);
}

export function setBrowserSecretCookie(event: RequestEvent, secret: string): void {
	event.cookies.set(DEVICE_SIGN_IN_COOKIE, secret, {
		path: DEVICE_SIGN_IN_API,
		httpOnly: true,
		secure: !dev,
		sameSite: 'strict',
		maxAge: Math.floor(DEVICE_SIGN_IN_TTL_MS / 1000),
	});
}

export function clearBrowserSecretCookie(event: RequestEvent): void {
	event.cookies.delete(DEVICE_SIGN_IN_COOKIE, { path: DEVICE_SIGN_IN_API });
}

export async function approverOf(locals: App.Locals): Promise<DeviceSignInApprover | null> {
	if (!locals.user || !locals.session) return null;
	const admin = isAdmin(locals.user);
	return {
		userId: locals.user.id,
		sessionId: locals.session.id,
		isAdmin: admin,
		freshlyVerified: admin && (await isSessionFreshlyAuthenticated(locals.session.id)),
	};
}

export async function readDeviceSignInBody(event: RequestEvent): Promise<Record<string, unknown> | Response> {
	const body = await readJsonBounded<unknown>(event.request, BODY_BYTES);
	if (!body.ok) return apiError(400, body.reason, 'The request body is not valid.');
	if (typeof body.value !== 'object' || body.value === null) {
		return apiError(400, 'invalid_json', 'The request body is not an object.');
	}
	return body.value as Record<string, unknown>;
}

export function statusWire(view: RequesterView): DeviceSignInStatusWire {
	const { approvingAccount } = view;
	return {
		...view,
		approvingAccount: approvingAccount && { ...approvingAccount, email: shownAddress(approvingAccount.email) },
		expiresAt: view.expiresAt.toISOString(),
	};
}

export function approvalWire(view: ApproverView): DeviceSignInApprovalWire {
	return { ...view, createdAt: view.createdAt.toISOString(), expiresAt: view.expiresAt.toISOString() };
}

export const noRequest = () => apiError(404, 'no_request', 'This browser has no open sign-in request.');
