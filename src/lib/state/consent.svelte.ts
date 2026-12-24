import { getContext, setContext } from 'svelte';
import { CONSENT_COOKIE, CONSENT_MAX_AGE } from '#lib/analytics/consent-cookie.ts';
import type { ConsentTier } from '#lib/types/db-enums.ts';
import { getCookie, setCookie } from '#lib/utils/cookies.ts';
import { browser } from '$app/env';

export type { ConsentTier };

const CONSENT_CTX = Symbol('consent');

/**
 * Best effort: the evidence row must never hold up the choice. The previous tier travels in the
 * body because the cookie sent with this request already holds the new one.
 */
function recordChoice(tier: ConsentTier, previous: ConsentTier | null) {
	const body = new FormData();
	body.set('tier', tier);
	body.set('previous', previous ?? '');
	fetch('/api/consent?/set', { method: 'POST', body, headers: { 'x-requested-with': 'fetch' } }).catch(() => {});
}

export function createConsentState() {
	let tier = $state<ConsentTier | null>(null);
	let resolved = $state(false);
	let bannerOpen = $state(false);

	$effect(() => {
		if (!browser) return;
		const raw = getCookie(CONSENT_COOKIE);
		// An unrecognised value (including the retired `full`) leaves tier null, so
		// the banner reappears and the visitor is asked against the current
		// description of the processing rather than a stale one.
		if (raw === 'necessary' || raw === 'analytics') {
			tier = raw;
		}
		resolved = true;
	});

	const needsBanner = $derived(resolved && tier === null);

	return {
		get tier() {
			return tier;
		},
		get resolved() {
			return resolved;
		},
		get needsBanner() {
			return needsBanner;
		},
		get bannerOpen() {
			return bannerOpen;
		},

		setTier(newTier: ConsentTier) {
			const previous = tier;
			tier = newTier;
			if (browser) {
				setCookie(CONSENT_COOKIE, newTier, { maxAge: CONSENT_MAX_AGE, secure: true });
				recordChoice(newTier, previous);
			}
		},

		reopenBanner() {
			bannerOpen = true;
		},

		closeBanner() {
			bannerOpen = false;
		},

		/** Clear cookie and reset to first-visit state (banner will auto-show) */
		resetTier() {
			tier = null;
			if (browser) {
				setCookie(CONSENT_COOKIE, '', { maxAge: 0, secure: true });
			}
		},
	};
}

/**
 * Call this in root layout alongside other contexts.
 */
export function setConsentContext() {
	const consent = createConsentState();
	setContext(CONSENT_CTX, consent);
	return consent;
}

export function getConsent() {
	return getContext<ReturnType<typeof createConsentState>>(CONSENT_CTX);
}
