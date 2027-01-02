import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { scorePatterns } from './search.ts';

describe('requests about communication and security', () => {
	it.each([
		['secure connection between services', 'crossing-contract'],
		['how do devices talk', 'device-link'],
		['post-quantum', 'transport-proof'],
		['is this connection safe', 'crossing-contract'],
		['secure by design', 'secure-by-design'],
		['threat modelling', 'secure-by-design'],
		['does our host really support post-quantum key exchange', 'transport-proof'],
		['which encryption algorithms do we use', 'replaceable-cryptography'],
		['service identity', 'caller-identity'],
		['garage door remote', 'device-link'],
		['sign firmware', 'signed-update'],
	])('finds the right record first for "%s"', (request, expected) => {
		const [first] = scorePatterns(request, REGISTRY.patterns);
		expect(first.pattern.id).toBe(expected);
	});

	it.each([
		['call a service in another language', 'external-service-runtime'],
		['database connection', 'postgres-connection'],
		['sign in with google', 'oauth-sign-in'],
	])('leaves "%s" to the record that builds it', (request, expected) => {
		const [first] = scorePatterns(request, REGISTRY.patterns);
		expect(first.pattern.id).toBe(expected);
	});
});
