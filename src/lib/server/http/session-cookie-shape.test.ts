/**
 * The session cookie shape the session hook trusts, held against cookies
 * signed the way Better Auth signs them: its own token generator, and the signer of `better-call`
 * (Better Auth's HTTP layer, not a dependency of this repository, so its four lines are mirrored
 * here: HMAC-SHA256, base64, `value.signature`, URL-encoded). If the token or signature format
 * changes, this fails before signed-in visitors read as anonymous. The routing table no longer
 * routes on it: a signed-in reader is served a public page's file like anyone (#203).
 */
import { generateId } from '@better-auth/core/utils/id';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE_PATTERN, VISITOR_COOKIE_PATTERN } from './static-delivery';

async function signCookieValue(value: string, secret: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
	return encodeURIComponent(`${value}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`);
}

const session = new RegExp(SESSION_COOKIE_PATTERN);
/** How the routing table matches it: anywhere in the `Cookie` header. */
const visitor = new RegExp(`.*(?:${VISITOR_COOKIE_PATTERN}).*`);

describe('session cookie shape', () => {
	it('matches every cookie Better Auth signs, under both of its names', async () => {
		for (let i = 0; i < 200; i++) {
			const value = await signCookieValue(generateId(32), `secret-${i}`);
			for (const name of ['better-auth.session_token', '__Secure-better-auth.session_token']) {
				const header = `theme=dark; ${name}=${value}; v10r_style=abc`;
				expect(session.test(header), header).toBe(true);
				expect(visitor.test(`theme=dark; ${name}=${value}`)).toBe(false);
			}
		}
	});

	it('does not match values that cannot verify', () => {
		for (const value of [
			'',
			'1',
			'x.y',
			'a'.repeat(32),
			`${'a'.repeat(32)}.short%3D`,
			`${'a'.repeat(31)}.${'b'.repeat(43)}%3D`,
		]) {
			const header = `better-auth.session_token=${value}`;
			expect(session.test(header), header).toBe(false);
			expect(visitor.test(header), header).toBe(false);
		}
	});

	it('still renders for the debug pairing and a custom palette', () => {
		expect(visitor.test('v10r_debug_owner=anything')).toBe(true);
		expect(visitor.test('v10r_style=x-CP_123')).toBe(true);
	});
});
