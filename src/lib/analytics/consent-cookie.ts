/**
 * Consent cookie identity — shared by the client banner that writes it and the server
 * hook that reads it.
 *
 * Dependency-free and outside `#lib/server/` on purpose: `state/consent.svelte.ts` runs in
 * the browser and cannot import server-only code.
 */

export const CONSENT_COOKIE = 'v10r_consent';

/** Consent cookie max-age (seconds, 6 months). */
export const CONSENT_MAX_AGE = 15_552_000;
