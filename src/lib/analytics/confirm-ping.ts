/**
 * Confirmation ping: one constant-payload POST per document load that marks the session as one
 * whose page ran our script (`sessions.human_confirmed_at`).
 *
 * Sent only while the visitor has agreed to analytics. A request our script makes the browser send
 * is terminal access (EDPB Guidelines 2/2023 ¶33), and no documented exemption covers it
 * (`docs/blueprint/analytics/privacy-semantics-assessment.md`, D1). Consent is read when the ping
 * leaves, so a withdrawal in the meantime stops it.
 *
 * Fires early, at min(1.5 s, first interaction), while the page is demonstrably alive: unload-time
 * delivery loses ~9 % of beacons, more on mobile.
 */

import { browser } from '$app/env';
import { beacon } from './transport';

const ENDPOINT = '/api/analytics/journey/confirm';
const DELAY_MS = 1500;

let initialized = false;
let token: string | null = null;
let consented: () => boolean = () => false;
let timer: ReturnType<typeof setTimeout> | undefined;

function send(): void {
	if (timer === undefined) return;
	clearTimeout(timer);
	timer = undefined;
	removeEventListener('pointerdown', send);
	removeEventListener('keydown', send);
	if (token && consented()) beacon(ENDPOINT, { token });
}

/**
 * Arm the one-shot ping. `confirmToken` is issued by the root layout load only at the `analytics`
 * tier, one per document load and bound to this connection's visitor hash.
 */
export function initConfirmPing(confirmToken: string | null, analyticsConsent: () => boolean): void {
	if (!browser || initialized) return;
	initialized = true;
	token = confirmToken;
	consented = analyticsConsent;
	if (!token) return;

	timer = setTimeout(send, DELAY_MS);
	addEventListener('pointerdown', send);
	addEventListener('keydown', send);
}

/** Renewed presence after a back-forward cache restore; `?restored` keeps it from counting as a pageview. */
export function refireConfirm(): void {
	if (!browser || !token || !consented()) return;
	beacon(`${ENDPOINT}?restored`, { token });
}
