import type { ConsentTier } from '#lib/types/db-enums.ts';

export type { ConsentTier };

const CONSENT_LEVELS: Record<ConsentTier, number> = { necessary: 0, analytics: 1 };

/**
 * Parse a raw cookie value into a valid ConsentTier (defaults to 'necessary').
 *
 * Anything unrecognised denies by default, so a typo or a tampered cookie can
 * never escalate. The retired `full` value is deliberately NOT special-cased:
 * it falls through to `necessary`, which means a visitor holding an old cookie
 * is asked again rather than being silently credited with consent they gave to
 * a different, now-nonexistent description of the processing.
 */
export function parseConsentTier(raw: string | undefined): ConsentTier {
	if (raw === 'necessary' || raw === 'analytics') return raw;
	return 'necessary';
}

export function hasConsent(actual: ConsentTier, required: ConsentTier): boolean {
	return CONSENT_LEVELS[actual] >= CONSENT_LEVELS[required];
}

const VISITOR_HEX_LENGTH = 32;

/**
 * Derive a pseudonymous visitor identifier from IP + User-Agent under one key.
 *
 * KEYED, deliberately. The IPv4 space is 2^32 and the population of real UA strings is
 * small, so an unkeyed digest is a lookup table away from plaintext on a read-only database
 * leak. The key is a parameter so this stays a pure function: `visitor.ts` supplies the
 * day's key, which changes every UTC day and cannot be recomputed once its salt is swept.
 * There is no unkeyed fallback.
 *
 * A pseudonym, not an anonymisation: whoever holds the day's key and a connection's address
 * and browser can recompute it.
 */
export async function hashVisitorId(raw: string, key: string): Promise<string> {
	const encoder = new TextEncoder();
	const hmacKey = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
		'sign',
	]);
	const mac = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(raw));
	const hex = Array.from(new Uint8Array(mac))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	// The prefix marks the construction: `v1_` one key for every day, `v2_` a key per UTC day.
	return `v2_${hex.slice(0, VISITOR_HEX_LENGTH)}`;
}

/**
 * Derive a cookieless session id for visitors WITHOUT analytics consent.
 *
 * TDDDG §25 / ePrivacy Art 5(3): a session cookie writes to terminal equipment
 * and is not strictly necessary, so it requires prior consent. Without consent
 * we store nothing on the device — the id is recomputed from the visitor hash
 * + UTC day, so page views within one day still group into one session
 * (Plausible/Fathom pattern). Rotates at UTC midnight.
 *
 * A plain digest is still right here: its input is already a keyed 128-bit
 * value, so there is no low-entropy preimage space to sweep. Keying it a second
 * time would add ceremony, not strength.
 */
export async function deriveCookielessSessionId(visitorId: string): Promise<string> {
	const day = new Date().toISOString().slice(0, 10);
	const data = new TextEncoder().encode(`${visitorId}:${day}`);
	const hash = await crypto.subtle.digest('SHA-256', data);
	const hex = Array.from(new Uint8Array(hash))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
	return `s_${hex.slice(0, 16)}`;
}
