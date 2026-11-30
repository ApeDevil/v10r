/**
 * The projection is attached only to the registry it was derived from (POE Slice 6): another
 * registry version, a wrong format or a different record set never silently supplies maturity.
 * Slice 7: nor does a body that does not correspond to the records, under the right digest.
 */
import { describe, expect, it } from 'vitest';
import { graphOf } from '../pattern-graph.ts';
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
	(id) => graphOf(registry).generalizations(id),
) as unknown as { registry: string; records: Record<string, unknown>; summary: Record<string, Record<string, number>> };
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

	describe('a malformed body under the right digest is refused, and never supplies a state', () => {
		type Body = {
			invariants: Record<string, unknown>[];
			evidence: Record<string, unknown>[];
			health: Record<string, unknown>[];
		};
		const specialized = registry.patterns.find(
			(record) =>
				record.specializes &&
				graphOf(registry)
					.inheritedInvariants(record.id)
					.some((g) => g.invariants.length > 0),
		);
		const withEvidence = registry.patterns.find((record) => record.evidence.length > 0 && record.invariants.length > 0);
		const showcaseRecord = registry.patterns.find((record) =>
			record.evidence.some((e) => e.kind === 'showcase' && e.verifiedBy),
		);
		const edit = (id: string, change: (body: Body) => void) => {
			const body = structuredClone(projection.records[id]) as Body;
			change(body);
			const problems = projectionProblems(registry, { ...projection, records: { ...projection.records, [id]: body } });
			expect(
				maturityOf(withVerification(registry, { ...projection, records: { ...projection.records, [id]: body } }), id),
			).toBe('unassessed');
			return problems.join('\n');
		};
		it('has fixtures for every rule (a vanished fixture would make these vacuous)', () => {
			expect(specialized && withEvidence && showcaseRecord).toBeTruthy();
		});
		it('an inherited invariant dropped, or its flag flipped', () => {
			const id = specialized?.id as string;
			expect(edit(id, (b) => b.invariants.pop())).toContain('invariants do not correspond');
			expect(
				edit(id, (b) => {
					b.invariants[b.invariants.length - 1].inherited = false;
				}),
			).toContain('inherited is false');
		});
		it('an own invariant renamed, an unknown status, or `by` naming foreign evidence', () => {
			const id = withEvidence?.id as string;
			expect(
				edit(id, (b) => {
					b.invariants[0].invariant = `${id}#renamed`;
				}),
			).toContain('not declared');
			expect(
				edit(id, (b) => {
					b.invariants[0].status = 'excellent';
				}),
			).toContain('not an invariant status');
			expect(
				edit(id, (b) => {
					b.invariants[0].by = ['other/check'];
				}),
			).toContain('does not declare');
		});
		it('evidence missing, reordered kind, unknown decision or result', () => {
			const id = withEvidence?.id as string;
			expect(edit(id, (b) => b.evidence.pop())).toContain('does not correspond to the declared evidence');
			expect(
				edit(id, (b) => {
					b.evidence[0].kind = 'live-check';
				}),
			).toMatch(/kind live-check|kind unit-test/);
			expect(
				edit(id, (b) => {
					b.evidence[0].decision = 'approved';
				}),
			).toContain('not an evidence decision');
			expect(
				edit(id, (b) => {
					b.evidence[0].result = 'green';
				}),
			).toContain('not a ledger result');
			expect(
				edit(id, (b) => {
					b.evidence[0].verifies = ['nowhere#x'];
				}),
			).toContain('does not hold');
		});
		it('a showcase without the check it is declared to be judged through', () => {
			const id = showcaseRecord?.id as string;
			const index = showcaseRecord?.evidence.findIndex((e) => e.kind === 'showcase' && e.verifiedBy) as number;
			expect(
				edit(id, (b) => {
					delete b.evidence[index].via;
				}),
			).toContain('via undefined');
		});
		it('an unknown health state, or health about undeclared evidence', () => {
			const id = withEvidence?.id as string;
			expect(edit(id, (b) => b.health.push({ evidence: `${id}/ghost`, state: 'not-run', detail: '' }))).toContain(
				'does not declare',
			);
			expect(edit(id, (b) => b.health.push({ evidence: b.evidence[0].evidence, state: 'fine', detail: '' }))).toContain(
				'not a health state',
			);
		});
		it('summary counts that the records do not add up to', () => {
			const summary = structuredClone(projection.summary);
			summary.maturity.proven += 1;
			expect(projectionProblems(registry, { ...projection, summary }).join()).toContain('proven');
			expect(projectionProblems(registry, { ...projection, summary: undefined }).join()).toContain('no summary');
		});
	});
});
