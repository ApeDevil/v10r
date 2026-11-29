/**
 * The projection is attached only to the registry it was derived from (POE Slice 6): another
 * registry version, a wrong format or a different record set never silently supplies maturity.
 */
import { describe, expect, it } from 'vitest';
import registryJson from '../registry.json';
import { registryDigest } from '../registry-digest.ts';
import { maturityOf, type Registry } from '../schema.ts';
import { projectionProblems, withVerification } from './attach.ts';
import { buildProjection } from './projection.ts';

const registry = registryJson as unknown as Registry;
// Derived here rather than read from the committed file: whether the committed projection is
// current is `patterns:evidence --check`'s question; this file tests the binding itself.
const projection = buildProjection(
	registry,
	{ format: 2, note: '', observations: [] },
	() => ({ identity: 'none', missing: [] }),
	() => [],
) as unknown as { registry: string; records: Record<string, unknown> };
const firstId = registry.patterns[0].id;

describe('attaching the verification projection', () => {
	it('attaches a projection derived from this registry', () => {
		expect(projectionProblems(registry, projection)).toEqual([]);
		const attached = withVerification(registry, projection);
		expect(attached.verificationRefused).toBeUndefined();
		expect(maturityOf(attached, firstId)).not.toBe('unassessed');
	});

	it('refuses a projection derived from another registry version', () => {
		const edited: Registry = {
			...registry,
			patterns: registry.patterns.map((record, index) =>
				index === 0 ? { ...record, summary: `${record.summary} (edited)` } : record,
			),
		};
		const attached = withVerification(edited, projection);
		expect(attached.verification).toBeUndefined();
		expect(attached.verificationRefused?.join()).toContain('derived from registry');
		expect(maturityOf(attached, firstId)).toBe('unassessed');
	});

	it('refuses a projection of an older format', () => {
		expect(projectionProblems(registry, { ...projection, format: 1 }).join()).toContain('format 1');
	});

	it('refuses a projection that misses or adds records, even under the right digest', () => {
		const { [firstId]: _gone, ...rest } = projection.records;
		expect(projectionProblems(registry, { ...projection, records: rest }).join()).toContain('no derivation for 1');
		const extra = { ...projection.records, 'not-a-record': { maturity: 'proven' } };
		expect(projectionProblems(registry, { ...projection, records: extra }).join()).toContain('not in the registry');
	});

	it('refuses a record without a derived maturity', () => {
		const records = { ...projection.records, [firstId]: { maturity: 'excellent' } };
		expect(projectionProblems(registry, { ...projection, records }).join()).toContain('no derived maturity');
	});

	it('the digest it is bound to is over the authored registry only, never itself', () => {
		const attached = withVerification(registry, projection);
		expect(registryDigest(attached)).toBe(registryDigest(registry));
		expect(projection.registry).toBe(registryDigest(registry));
	});
});
