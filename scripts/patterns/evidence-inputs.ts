/**
 * What the evidence runner and its reporter need from the registry: every declared evidence with its
 * record, and today's content identity of each. One place, so the identity captured before a run and
 * the identity recorded after it are computed the same way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentIdentity, type EvidenceIdentity } from '../../pattern-library/evidence/content-identity.ts';
import type { PatternEvidence } from '../../pattern-library/evidence/evidence-model.ts';
import { declaredEvidenceOf, invariantDigests } from '../../pattern-library/evidence/projection.ts';
import { type EvidenceSnapshot, snapshotOf } from '../../pattern-library/evidence/run-report.ts';
import { parseRegistry, type Registry } from '../../pattern-library/schema.ts';

export function authoredRegistry(root: string): Registry {
	const { registry, errors } = parseRegistry(
		JSON.parse(readFileSync(join(root, 'pattern-library', 'registry.json'), 'utf8')),
	);
	if (!registry) throw new Error(`registry.json does not parse: ${errors.slice(0, 5).join('; ')}`);
	return registry;
}

export function declaredEvidence(root: string, registry: Registry = authoredRegistry(root)): PatternEvidence[] {
	return declaredEvidenceOf(registry).map((evidence) => evidence);
}

export function codeRefsOf(registry: Registry): Map<string, string[]> {
	return new Map(registry.patterns.map((record) => [record.id, record.code.map((ref) => ref.path)]));
}

export function evidenceIdentities(
	root: string,
	evidence: readonly PatternEvidence[],
	registry: Registry = authoredRegistry(root),
): Record<string, EvidenceIdentity> {
	const refs = codeRefsOf(registry);
	return Object.fromEntries(
		evidence.map((entry) => [entry.ref, contentIdentity(root, refs.get(entry.record) ?? [], entry)]),
	);
}

/**
 * Today's execution snapshot of every given evidence (`run-report.ts`): identity, declaration and
 * scope digests, covered invariant digests. Captured by a reporter before its run, and again when
 * the run is recorded, by this one function.
 */
export function evidenceSnapshots(
	root: string,
	evidence: readonly PatternEvidence[],
	registry: Registry = authoredRegistry(root),
): Record<string, EvidenceSnapshot> {
	const identities = evidenceIdentities(root, evidence, registry);
	const digests = invariantDigests(registry);
	return Object.fromEntries(
		evidence.map((entry) => [entry.ref, snapshotOf(entry, identities[entry.ref], (id) => digests.get(id))]),
	);
}
