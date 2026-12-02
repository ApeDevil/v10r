/** One credential list (S-5): what each consumer redacts or refuses, and what it must leave alone. */
import { describe, expect, it } from 'vitest';
import { containsCredential, containsSecretShape, redactCredentials } from './credential-shapes';

const CREDENTIALS = [
	'sk-proj-abc123def456ghi789jkl0',
	'sk_live_abcdefghij0123',
	'ghp_abcdefghijklmnopqrstuvwxyz0123',
	'github_pat_11ABCDEFG0123456789_abcdefghij',
	'glpat-abcdefghij0123456789',
	'xoxb-1234567890-abcdefghij',
	'AKIAIOSFODNN7EXAMPLE',
	'AIzaSyA1234567890abcdefghijklmnopqrstu',
	'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
	'postgres://user:hunter2@db.example/app',
	'Bearer abcdefghijklmnop',
	'-----BEGIN RSA PRIVATE KEY-----',
];

describe('credential shapes', () => {
	it.each(CREDENTIALS)('recognises %s', (value) => {
		expect(containsCredential(`text ${value} text`)).toBe(true);
		expect(redactCredentials(`a ${value} b`)).not.toContain(value.slice(6, 14));
	});

	it('leaves ordinary words, ids and commit hashes alone', () => {
		for (const text of ['desk-awareness', 'task-runner', 'doc_a1b2c3d4', 'Bearer of bad news', 'sk-', 'ghp_x']) {
			expect(containsCredential(text), text).toBe(false);
			expect(redactCredentials(text)).toBe(text);
		}
		// A 40-character commit hash is not a credential format (refusal stays precise) …
		const sha = 'da39a3ee5e6b4b0d3255bfef95601890afd80709';
		expect(containsCredential(sha)).toBe(false);
		// … but it IS an opaque secret-length run, which a log field and the telemetry scrub reject.
		expect(containsSecretShape(sha)).toBe(true);
		expect(redactCredentials(`x ${sha}`, { opaqueRuns: true, replacement: '[r]' })).toBe('x [r]');
	});
});
