/**
 * The verification projection (POE Slice 5): ONE derivation of maturity and verification health for
 * every record, generated from the registry (authored), the ledger (generated observations) and
 * today's content identities. Every consumer — pages, skills, the hosted and offline MCP, search,
 * the explorer, the bundle — reads this projection; none derives maturity on its own.
 *
 * Deterministic: no timestamps, no identities. Re-running the same checks on the same code gives the
 * same projection, so the generated file only changes when what is known about a record changes.
 * Historical observations stay in the ledger; this is the currently applicable view.
 *
 * Bound to the registry it was derived from (`registry`, checked by `attach.ts` when it is attached).
 *
 * Filesystem-free: the caller supplies identities, so consumers never need the filesystem or Vitest.
 */
import { registryDigest } from '../registry-digest.ts';
import type { Registry } from '../schema.ts';
import {
	type DerivedMaturity,
	deriveMaturity,
	type EvidenceCurrentIdentity,
	type HealthFinding,
	type HealthState,
	type InvariantDerivation,
} from './derive-maturity.ts';
import {
	globalEvidenceId,
	type LedgerResult,
	type PatternEvidence,
	type PatternEvidenceKind,
	validateLedger,
} from './evidence-model.ts';
import { invariantDigestOf } from './invariant-digest.ts';

export const PROJECTION_FORMAT = 2;

export interface RecordVerification {
	maturity: DerivedMaturity;
	reason: string;
	invariants: InvariantDerivation[];
	health: HealthFinding[];
	evidence: { id: string; kind: PatternEvidenceKind; result: LedgerResult | 'none'; applicable: boolean }[];
}

export interface VerificationProjection {
	format: typeof PROJECTION_FORMAT;
	note: string;
	/** `registryDigest` of the authored registry it was derived from; checked when it is attached. */
	registry: string;
	summary: {
		maturity: Record<DerivedMaturity, number>;
		health: Partial<Record<HealthState, number>>;
		invariants: Record<InvariantDerivation['status'], number>;
	};
	records: Record<string, RecordVerification>;
}

/** Every declared evidence of the registry, with its record attached. */
export function declaredEvidenceOf(registry: Registry): PatternEvidence[] {
	return registry.patterns.flatMap((record) =>
		record.evidence.map((entry) => ({ ...entry, record: record.id, ref: globalEvidenceId(record.id, entry.id) })),
	);
}

/** Today's text digest per global invariant id (`<record>#<key>`). */
export function invariantDigests(registry: Registry): Map<string, string> {
	return new Map(
		registry.patterns.flatMap((record) =>
			record.invariants.map(
				(invariant) => [`${record.id}#${invariant.key}`, invariantDigestOf(invariant.text)] as const,
			),
		),
	);
}

export function buildProjection(
	registry: Registry,
	ledger: unknown,
	identityOf: (evidence: PatternEvidence) => EvidenceCurrentIdentity,
	/** The generalization chain per record, nearest first (from the graph module). */
	generalizations: (id: string) => string[],
): VerificationProjection {
	const declared = declaredEvidenceOf(registry);
	const byRef = new Map(declared.map((evidence) => [evidence.ref, evidence]));
	const { valid, problems } = validateLedger(ledger, byRef);
	const digests = invariantDigests(registry);
	const byId = new Map(registry.patterns.map((record) => [record.id, record]));
	const ledgerWide = problems.get('') ?? [];
	const records: Record<string, RecordVerification> = {};
	for (const record of registry.patterns) {
		const evidence = declared.filter((entry) => entry.record === record.id);
		const observations = valid.filter((observation) => observation.record === record.id);
		const derivation = deriveMaturity({
			record: record.id,
			kind: record.kind,
			hasCode: record.code.length > 0,
			invariants: record.invariants,
			inherited: generalizations(record.id).flatMap((origin) =>
				(byId.get(origin)?.invariants ?? []).map((invariant) => ({ origin, invariant })),
			),
			evidence,
			observations,
			invalid: new Map(evidence.map((entry) => [entry.ref, [...ledgerWide, ...(problems.get(entry.ref) ?? [])]])),
			currentIdentity: identityOf,
			currentDigest: (id) => digests.get(id),
		});
		const applicable = new Set(
			derivation.invariants.flatMap((entry) =>
				entry.status === 'verified' || entry.status === 'partial' ? entry.by : [],
			),
		);
		const unhealthy = new Set(derivation.health.map((finding) => finding.evidence));
		records[record.id] = {
			maturity: derivation.maturity,
			reason: derivation.reason,
			invariants: derivation.invariants,
			health: derivation.health,
			evidence: evidence.map((entry) => ({
				id: entry.ref,
				kind: entry.kind,
				result: observations.find((observation) => observation.evidence === entry.ref)?.result ?? 'none',
				applicable:
					applicable.has(entry.ref) ||
					(!unhealthy.has(entry.ref) && observations.some((o) => o.evidence === entry.ref && o.result === 'passed')),
			})),
		};
	}
	const count = <K extends string>(keys: readonly K[], values: K[]) =>
		Object.fromEntries(keys.map((key) => [key, values.filter((value) => value === key).length])) as Record<K, number>;
	const all = Object.values(records);
	const healthStates = all.flatMap((entry) => entry.health.map((finding) => finding.state));
	return {
		format: PROJECTION_FORMAT,
		note: "GENERATED by `bun run patterns:evidence` from registry.json, verification-ledger.json and today's files. Never edit by hand. Maturity is derived; health is reported beside it.",
		registry: registryDigest(registry),
		summary: {
			maturity: count(
				['planned', 'implemented', 'demonstrated', 'proven'] as const,
				all.map((entry) => entry.maturity),
			),
			health: Object.fromEntries(
				[...new Set(healthStates)].sort().map((state) => [state, healthStates.filter((s) => s === state).length]),
			),
			invariants: count(
				['verified', 'partial', 'unverified', 'failing'] as const,
				all.flatMap((entry) => entry.invariants.filter((i) => !i.inherited).map((i) => i.status)),
			),
		},
		records,
	};
}
