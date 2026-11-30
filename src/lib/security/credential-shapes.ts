/**
 * What a credential looks like, decided once (finding S-5). Four modules used to keep their
 * own lists — and drifted: one matched `sk-` without a word boundary, so it redacted the middle
 * of "desk-awareness". Every redaction and every refusal now asks this module.
 *
 * Two tiers, because their precision differs:
 *  - `CREDENTIAL_SHAPES`: structured, well-known formats (vendor prefixes, PEM, JWT, a URL with
 *    userinfo, a bearer header). High precision: safe to REFUSE on (an external tool argument).
 *  - `OPAQUE_SECRET_RUN`: a long unbroken base64-ish run, the shape of a raw key with no prefix.
 *    It also matches hashes and ids, so it is used to redact free text that should never hold
 *    either, and to reject a log field, never to refuse user content.
 *
 * A floor, not a guarantee: no list recognises a bespoke token format. The stronger controls stay
 * where they are — diagnostics built from permitted fields, secrets never written at all.
 *
 * Pure, dependency-free and outside the server tree: `#lib/server/errors` (which may import nothing
 * from the server tree) and the bare-Bun scripts reach it too.
 */

/** Well-known credential formats. Non-global: safe to `.test()` repeatedly. */
export const CREDENTIAL_SHAPES: readonly RegExp[] = [
	/-----BEGIN [A-Z ]*PRIVATE KEY-----/,
	/\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}/,
	/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/,
	/\bgh[pousr]_[A-Za-z0-9]{20,}/,
	/\bgithub_pat_[A-Za-z0-9_]{20,}/,
	/\bglpat-[A-Za-z0-9_-]{16,}/,
	/\bxox[abprs]-[A-Za-z0-9-]{10,}/,
	/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
	/\bAIza[0-9A-Za-z_-]{30,}/,
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
	/\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@/]+@/i,
	/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
];

/** A long unbroken base64-ish run: a raw key with no recognisable prefix (or a hash). */
export const OPAQUE_SECRET_RUN = /[A-Za-z0-9+/=_-]{40,}/;

/** Does the text contain a well-known credential format? */
export function containsCredential(text: string): boolean {
	return CREDENTIAL_SHAPES.some((shape) => shape.test(text));
}

/** Does the text contain a credential format or an opaque secret-length run? */
export function containsSecretShape(text: string): boolean {
	return containsCredential(text) || OPAQUE_SECRET_RUN.test(text);
}

/**
 * Replace every credential format (and, with `opaqueRuns`, every opaque run) by `replacement`.
 * Credential formats first, so the specific match wins over the generic run.
 */
export function redactCredentials(text: string, options: { replacement?: string; opaqueRuns?: boolean } = {}): string {
	const replacement = options.replacement ?? '[REDACTED]';
	let out = text;
	for (const shape of CREDENTIAL_SHAPES) out = out.replace(new RegExp(shape.source, `${shape.flags}g`), replacement);
	if (options.opaqueRuns) out = out.replace(new RegExp(OPAQUE_SECRET_RUN.source, 'g'), replacement);
	return out;
}
