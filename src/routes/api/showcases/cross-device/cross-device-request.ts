import type { RequestEvent } from '@sveltejs/kit';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { passkeysEnabled, siteUrl } from '#lib/server/auth/index.ts';
import { readJsonBounded } from '#lib/server/http/body.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { createLimiter, type Limiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError } from '#lib/server/http/response.ts';
import {
	CROSS_DEVICE_BODY_BYTES,
	CROSS_DEVICE_CEREMONY_LIMIT,
	CROSS_DEVICE_START_LIMIT,
	CROSS_DEVICE_STATUS_LIMIT,
	DEMO_RECEIVER_COOKIE,
	DEMO_SESSION_COOKIE,
	type DemoAccountRecord,
	type DemoRelyingParty,
	demoRelyingParty,
	describeDevice,
	endSession,
	type InitiatorTransferView,
	type IssuedSession,
	type ReceiverTransferView,
	type ResolvedSession,
	resolveSession,
	setDemoSessionCookie,
} from '#lib/server/showcases/cross-device/index.ts';
import {
	type DemoAccountView,
	type InitiatorTransferStatus,
	type ReceiverClaimStatus,
	type ReceiverTransferStatus,
	TRANSFER_FRAGMENT_KEY,
} from '#lib/showcases/cross-device/cross-device-view.ts';

const limiters = {
	start: createLimiter('rl:showcase:cross-device:start', CROSS_DEVICE_START_LIMIT.max, CROSS_DEVICE_START_LIMIT.window),
	ceremony: createLimiter(
		'rl:showcase:cross-device:ceremony',
		CROSS_DEVICE_CEREMONY_LIMIT.max,
		CROSS_DEVICE_CEREMONY_LIMIT.window,
	),
	status: createLimiter(
		'rl:showcase:cross-device:status',
		CROSS_DEVICE_STATUS_LIMIT.max,
		CROSS_DEVICE_STATUS_LIMIT.window,
	),
} satisfies Record<string, Limiter>;

export type CrossDeviceLimit = keyof typeof limiters;

export async function crossDeviceRateLimit(event: RequestEvent, limit: CrossDeviceLimit): Promise<Response | null> {
	const { success, reset } = await limiters[limit].limit(ipLimitKey(getClientIp(event)));
	return success ? null : rateLimitResponse(reset);
}

export async function requireDemoSession(
	event: RequestEvent,
): Promise<{ session: ResolvedSession; refusal: null } | { session: null; refusal: Response }> {
	const session = await resolveSession(event.cookies.get(DEMO_SESSION_COOKIE));
	return session
		? { session, refusal: null }
		: { session: null, refusal: apiError(401, 'demo_signed_out', 'This browser has no demo session.') };
}

export function receiverSecretOf(event: RequestEvent): string | undefined {
	return event.cookies.get(DEMO_RECEIVER_COOKIE);
}

export function requestDeviceHint(event: RequestEvent): string {
	return describeDevice(event.request.headers.get('user-agent'));
}

export function demoPasskeyParty(): DemoRelyingParty | null {
	return passkeysEnabled ? demoRelyingParty(siteUrl) : null;
}

export async function readCrossDeviceBody(event: RequestEvent): Promise<Record<string, unknown> | Response> {
	const body = await readJsonBounded<unknown>(event.request, CROSS_DEVICE_BODY_BYTES);
	if (!body.ok) return apiError(400, body.reason, 'The request body is not valid.');
	if (typeof body.value !== 'object' || body.value === null) {
		return apiError(400, 'invalid_json', 'The request body is not an object.');
	}
	return body.value as Record<string, unknown>;
}

export function transferAddress(locale: Locale, handle: string): string {
	const page = localizeHref('/showcases/cross-device', { locale });
	return `${siteUrl.origin}${page}#${TRANSFER_FRAGMENT_KEY}=${handle}`;
}

export function accountWire(record: DemoAccountRecord): DemoAccountView {
	return {
		label: record.label,
		expiresAt: record.expiresAt.toISOString(),
		sessions: record.sessions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
		passkeys: record.passkeys.map((p) => ({
			...p,
			createdAt: p.createdAt.toISOString(),
			lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
		})),
	};
}

export function initiatorWire(view: InitiatorTransferView): InitiatorTransferStatus {
	return {
		stage: view.stage,
		expiresAt: view.expiresAt.toISOString(),
		receiverHint: view.receiverHint,
		sameNetwork: view.sameNetwork,
		codesLeft: view.codesLeft,
	};
}

export function receiverWire(view: ReceiverTransferView): ReceiverTransferStatus {
	return { ...view, expiresAt: view.expiresAt.toISOString() };
}

export function receiverClaimWire(view: ReceiverTransferView, matchCode: string): ReceiverClaimStatus {
	return { ...receiverWire(view), matchCode };
}

export async function currentDemoSession(event: RequestEvent): Promise<ResolvedSession | null> {
	return resolveSession(event.cookies.get(DEMO_SESSION_COOKIE));
}

export async function replaceDemoSession(event: RequestEvent, issued: IssuedSession): Promise<void> {
	const previous = await currentDemoSession(event);
	if (previous && previous.sessionId !== issued.sessionId) await endSession(previous);
	setDemoSessionCookie(event.cookies, issued.token, issued.expiresAt);
}
