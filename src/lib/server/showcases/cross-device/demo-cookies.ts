import type { CookieJar } from '#lib/server/pairing/index.ts';
import { CROSS_DEVICE_API } from '#lib/showcases/cross-device/cross-device-view.ts';
import { RECEIVER_COOKIE_TTL_MS } from './config.ts';

export const DEMO_SESSION_COOKIE = 'v10r_xd_session';
export const DEMO_RECEIVER_COOKIE = 'v10r_xd_receiver';

function cookieOptions(expiresAt: Date) {
	return {
		path: CROSS_DEVICE_API,
		httpOnly: true,
		secure: true,
		sameSite: 'strict' as const,
		maxAge: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
	};
}

export function setDemoSessionCookie(cookies: CookieJar, token: string, expiresAt: Date): void {
	cookies.set(DEMO_SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export function clearDemoSessionCookie(cookies: CookieJar): void {
	cookies.delete(DEMO_SESSION_COOKIE, { path: CROSS_DEVICE_API });
}

export function setReceiverCookie(cookies: CookieJar, secret: string): void {
	cookies.set(DEMO_RECEIVER_COOKIE, secret, cookieOptions(new Date(Date.now() + RECEIVER_COOKIE_TTL_MS)));
}

export function clearReceiverCookie(cookies: CookieJar): void {
	cookies.delete(DEMO_RECEIVER_COOKIE, { path: CROSS_DEVICE_API });
}
