import { test as base } from '@playwright/test';
import { CONSENT_COOKIE } from '../../src/lib/analytics/consent-cookie.ts';
import { STYLE_COOKIE_NAME, serializeStyleCookie } from '../../src/lib/styles/random/cookie.ts';
import type { StyleConfig } from '../../src/lib/styles/random/types.ts';

const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//;
const EMPTY_STYLESHEET = { contentType: 'text/css', body: '' };

export const styleCookie = (paletteId: string) =>
	encodeURIComponent(serializeStyleCookie({ paletteId, typographyId: 'T1', radiusId: 'R2' } as StyleConfig));

/**
 * A first visit draws its palette, typography and radius at random and asks for consent, so two
 * runs of one test see two pages. These contexts start with every such choice made, and no request
 * leaves this machine: `outsideRequests` lists the ones that tried.
 */
export const test = base.extend<{ outsideRequests: string[] }>({
	locale: 'en-US',
	timezoneId: 'UTC',
	colorScheme: 'light',
	contextOptions: { reducedMotion: 'reduce' },
	serviceWorkers: 'block',
	outsideRequests: [
		async ({ context, baseURL }, use) => {
			const url = baseURL ?? 'http://localhost:5173';
			await context.addCookies([
				{ name: STYLE_COOKIE_NAME, value: styleCookie('P1'), url },
				{ name: CONSENT_COOKIE, value: 'necessary', url },
				{ name: 'theme', value: 'light', url },
			]);
			const outside: string[] = [];
			await context.route(
				(address) => /^https?:/.test(address.protocol) && !LOOPBACK.test(address.href),
				(route) => {
					outside.push(route.request().url());
					return route.request().resourceType() === 'stylesheet' ? route.fulfill(EMPTY_STYLESHEET) : route.abort();
				},
			);
			await use(outside);
		},
		{ auto: true },
	],
});

export { expect } from '@playwright/test';
