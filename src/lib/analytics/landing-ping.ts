/**
 * Landing ping: the pageview of a page the CDN served as a file.
 *
 * A rendered page is counted by the server hook that rendered it, and confirmed by the confirm
 * ping. A page served as a file ran no hook, so this one POST does both: the server records the
 * pageview and, because a script sent it, the confirmation with it (`api/analytics/journey/landing`).
 *
 * Like the confirm ping it reads nothing from the device and fires early, at min(1.5 s, first
 * interaction), for the reasons given in `confirm-ping.ts`. Which page loaded travels in the
 * `Referer` header the browser adds by itself. The document's own referrer is added only once the
 * visitor has agreed to analytics, and the server ignores it otherwise.
 *
 * Loaded on demand by the public layout, so a rendered page never downloads it.
 */
import { browser, dev } from '$app/env';
import { beacon } from './transport';

const ENDPOINT = '/api/analytics/journey/landing';
const DELAY_MS = 1500;

let initialized = false;

/** `analyticsConsent` is asked when the ping is sent, by which time consent state has resolved. */
export function initLandingPing(analyticsConsent: () => boolean): void {
	// Gated on `dev` like the other collectors: the dev server writes to the production database.
	if (!browser || dev || initialized) return;
	initialized = true;

	let timer: ReturnType<typeof setTimeout> | undefined;
	const send = () => {
		if (timer === undefined) return;
		clearTimeout(timer);
		timer = undefined;
		removeEventListener('pointerdown', send);
		removeEventListener('keydown', send);
		beacon(ENDPOINT, analyticsConsent() && document.referrer ? { referrer: document.referrer } : {});
	};
	timer = setTimeout(send, DELAY_MS);
	addEventListener('pointerdown', send, { once: true });
	addEventListener('keydown', send, { once: true });
}
