/**
 * Derived maturity (POE Slice 5, D-08) — deterministic, from current applicable evidence only.
 *
 * Per invariant (own and inherited): `verified` when an applicable passing MACHINE check of this
 * record covers it fully; `partial` when the only applicable checks cover part of it; otherwise
 * `unverified`. Applicable = a ledger result exists, passed, and is fresh (its content identity and
 * the covered invariants' text digests equal today's).
 *
 * Maturity, per entity kind:
 * - pattern / workflow:
 *     proven        ⇔ code refs ∧ ≥ 1 invariant ∧ every invariant (own + inherited) verified
 *     demonstrated  ⇔ code refs ∧ some applicable passing evidence (a machine check covering an
 *                     invariant, a showcase whose executed check passed, a measurement, a live check)
 *     implemented   ⇔ code refs, nothing applicable
 *     planned       ⇔ no code refs
 *   A record with no invariants can be demonstrated, never proven: an absence of claims is not proof.
 * - principle: a principle is not a software module. `demonstrated` ⇔ applicable conformance
 *   evidence (a conformance check, or a machine check that asserts the principle); otherwise
 *   `planned` (stated, conformance not shown). Never `implemented` or `proven`.
 *
 * Verification HEALTH is separate from maturity and never folded into it: a failed current check,
 * a stale result and a check that did not run are each reported, whatever the maturity is.
 */
import type { KeyedInvariant, LedgerEntry, PatternEvidence, PatternEvidenceKind } from './evidence-model.ts';
import { MACHINE_EVIDENCE_KINDS } from './evidence-model.ts';

export const DERIVED_MATURITIES = ['planned', 'implemented', 'demonstrated', 'proven'] as const;
export type DerivedMaturity = (typeof DERIVED_MATURITIES)[number];

export interface MaturityInput {
	record: string;
	kind: 'pattern' | 'workflow' | 'principle';
	hasCode: boolean;
	/** The record's own keyed invariants. */
	invariants: KeyedInvariant[];
	/** Invariants inherited from its generalization chain, with their origin record. */
	inherited: { origin: string; invariant: KeyedInvariant }[];
	/** Evidence declared for THIS record (a generalization's evidence is not passed in). */
	evidence: PatternEvidence[];
	ledger: readonly LedgerEntry[];
	/** Today's content identity per evidence id (recomputed, never read from the ledger). */
	currentIdentity: (evidenceId: string) => string | undefined;
	/** Today's text digest per `<record>#<key>`. */
	currentDigest: (invariant: string) => string | undefined;
}

export type InvariantStatus = 'verified' | 'partial' | 'unverified';

export interface HealthFinding {
	evidence: string;
	state: 'failed' | 'stale' | 'not-run' | 'skipped' | 'unavailable' | 'expected-failure' | 'unverified-showcase';
	detail: string;
}

export interface MaturityDerivation {
	record: string;
	maturity: DerivedMaturity;
	/** Why this maturity and not the next one up, in words. */
	reason: string;
	invariants: { invariant: string; inherited: boolean; status: InvariantStatus; by: string[]; gap?: string }[];
	health: HealthFinding[];
}

const isMachine = (kind: PatternEvidenceKind) => MACHINE_EVIDENCE_KINDS.includes(kind);

function staleness(entry: LedgerEntry, input: MaturityInput): string | null {
	const identity = input.currentIdentity(entry.evidence);
	if (identity !== entry.contentIdentity) return 'the files it verified changed since it ran';
	for (const [invariant, digest] of Object.entries(entry.invariantDigests)) {
		if (input.currentDigest(invariant) !== digest) return `the meaning of ${invariant} changed since it ran: reassess`;
	}
	return null;
}

export function deriveMaturity(input: MaturityInput): MaturityDerivation {
	const health: HealthFinding[] = [];
	const latest = new Map<string, LedgerEntry>();
	for (const entry of input.ledger) {
		const previous = latest.get(entry.evidence);
		if (!previous || previous.executedAt <= entry.executedAt) latest.set(entry.evidence, entry);
	}
	/** Evidence ids whose current result may count. */
	const applicable = new Set<string>();
	for (const evidence of input.evidence) {
		// A showcase has no result of its own: it is judged through its `verifiedBy` check below.
		if (evidence.kind === 'showcase') continue;
		const entry = latest.get(evidence.id);
		if (!entry) {
			// A missing result is never a success.
			health.push({ evidence: evidence.id, state: 'not-run', detail: 'no recorded execution' });
			continue;
		}
		if (entry.result !== 'passed') {
			health.push({
				evidence: evidence.id,
				state: entry.result as HealthFinding['state'],
				detail: entry.failures.length > 0 ? entry.failures.join('; ') : (entry.limitation ?? entry.result),
			});
			continue;
		}
		const stale = staleness(entry, input);
		if (stale) {
			health.push({ evidence: evidence.id, state: 'stale', detail: stale });
			continue;
		}
		applicable.add(evidence.id);
	}
	// A showcase counts only through a passing executed check of it.
	for (const evidence of input.evidence) {
		if (evidence.kind !== 'showcase') continue;
		if (!evidence.verifiedBy || !applicable.has(evidence.verifiedBy)) {
			applicable.delete(evidence.id);
			health.push({
				evidence: evidence.id,
				state: 'unverified-showcase',
				detail: evidence.verifiedBy
					? `its check ${evidence.verifiedBy} has no applicable passing result`
					: 'no executed check of the route',
			});
		} else {
			applicable.add(evidence.id);
		}
	}

	const all = [
		...input.invariants.map((invariant) => ({ id: `${input.record}#${invariant.key}`, inherited: false })),
		...input.inherited.map(({ origin, invariant }) => ({ id: `${origin}#${invariant.key}`, inherited: true })),
	];
	const invariants = all.map(({ id, inherited }) => {
		const covering = input.evidence.filter(
			(evidence) =>
				applicable.has(evidence.id) &&
				isMachine(evidence.kind) &&
				evidence.covers.invariants.some((covered) => covered.invariant === id),
		);
		const full = covering.filter((evidence) =>
			evidence.covers.invariants.some((covered) => covered.invariant === id && !covered.partial),
		);
		const gaps = covering.flatMap((evidence) =>
			evidence.covers.invariants.filter((covered) => covered.invariant === id && covered.partial).map((c) => c.partial),
		);
		const status: InvariantStatus = full.length > 0 ? 'verified' : covering.length > 0 ? 'partial' : 'unverified';
		return {
			invariant: id,
			inherited,
			status,
			by: (full.length > 0 ? full : covering).map((evidence) => evidence.id),
			...(status === 'partial' ? { gap: gaps.join('; ') } : {}),
		};
	});

	const anyApplicable = input.evidence.some(
		(evidence) =>
			applicable.has(evidence.id) &&
			(!isMachine(evidence.kind) || evidence.covers.invariants.length > 0 || (evidence.covers.claims ?? []).length > 0),
	);
	const unverified = invariants.filter((entry) => entry.status !== 'verified');

	if (input.kind === 'principle') {
		const conformance = input.evidence.some(
			(evidence) => applicable.has(evidence.id) && (evidence.kind === 'conformance-check' || isMachine(evidence.kind)),
		);
		return {
			record: input.record,
			maturity: conformance ? 'demonstrated' : 'planned',
			reason: conformance
				? 'conformance evidence shows an implementation following it; a principle is never "implemented" or "proven"'
				: 'stated; no applicable conformance evidence',
			invariants,
			health,
		};
	}
	let maturity: DerivedMaturity;
	let reason: string;
	if (!input.hasCode) {
		maturity = 'planned';
		reason = 'no code refs';
	} else if (invariants.length > 0 && unverified.length === 0) {
		maturity = 'proven';
		reason = `every invariant (${invariants.length}, ${invariants.filter((i) => i.inherited).length} inherited) is verified by an applicable passing machine check`;
	} else if (anyApplicable) {
		maturity = 'demonstrated';
		reason =
			invariants.length === 0
				? 'shown working, but it declares no invariant: nothing to prove'
				: `shown working; not proven: ${unverified.length} of ${invariants.length} invariants not fully verified (${unverified.map((entry) => entry.invariant).join(', ')})`;
	} else {
		maturity = 'implemented';
		reason = 'code exists; no applicable passing evidence';
	}
	return { record: input.record, maturity, reason, invariants, health };
}
