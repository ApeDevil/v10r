/**
 * The registry's content identity: a SHA-256 over its canonical JSON serialization, cut to 16 hex
 * characters. Two registries with the same digest hold the same knowledge, whatever their file
 * formatting; any change to a record, relationship or vocabulary entry changes it. Benchmarks,
 * tool responses and derived surfaces carry it instead of a hand-bumped version string, so a
 * result can always say exactly which registry it was measured on.
 *
 * Server-side only (`node:crypto`, available under Bun and Node alike); never import it from code
 * that ships to the browser.
 */
import { createHash } from 'node:crypto';
import type { Registry } from './schema.ts';

/**
 * Over the AUTHORED registry only: the attached verification projection (and a refusal of one) is
 * generated from the registry and carries this digest, so including it would make the digest depend
 * on itself. One digest names the registry everywhere — the projection, tool responses, skills, benches.
 */
const digests = new WeakMap<Registry, string>();

export function registryDigest(registry: Registry): string {
	let digest = digests.get(registry);
	if (digest === undefined) {
		const { verification: _verification, verificationRefused: _refused, ...authored } = registry;
		digest = createHash('sha256').update(JSON.stringify(authored)).digest('hex').slice(0, 16);
		digests.set(registry, digest);
	}
	return digest;
}
