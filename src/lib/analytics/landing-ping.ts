/**
 * Landing ping: the pageview of a page the CDN served as a file, which ran no server hook.
 *
 * Sent only while the visitor has agreed to analytics, for the reason given in `confirm-ping.ts`.
 * The server records the pageview and, because a script sent it, the confirmation with it
 * (`api/analytics/journey/landing`). Which page loaded travels in the `Referer` header.
 *
 * Loaded on demand by the public layout once consent is given, so a rendered page and a visitor
 * without consent never download it.
 */
import { browser, dev } from '$app/env';
import { beacon } from './transport';

const ENDPOINT = '/api/analytics/journey/landing';
const DELAY_MS = 1500;

let initialized = false;

export function initLandingPing(analyticsConsent: () => boolean): void {
	if (!browser || dev || initialized) return;
	initialized = true;

	let timer: ReturnType<typeof setTimeout> | undefined;
	const send = () => {
		if (timer === undefined) return;
		clearTimeout(timer);
		timer = undefined;
		removeEventListener('pointerdown', send);
		removeEventListener('keydown', send);
		if (!analyticsConsent()) return;
		beacon(ENDPOINT, document.referrer ? { referrer: document.referrer } : {});
	};
	timer = setTimeout(send, DELAY_MS);
	addEventListener('pointerdown', send, { once: true });
	addEventListener('keydown', send, { once: true });
}
