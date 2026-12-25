/**
 * Derived maturity — deterministic, from current applicable evidence only.
 *
 * An observation is APPLICABLE when it is valid (ledger validation), passed, fresh (its content
 * identity and every covered invariant's text digest equal today's), and no required file is missing.
 *
 * Per invariant (own and inherited):
 *   failing     a fresh failed / incomplete / expected-failure observation of a check covering it
 *   verified    an applicable machine check of THIS record covers it fully, in every environment it
 *               declares and the runner observed; or its reviewed `combined` group holds: ≥ 2
 *               distinct MACHINE checks of this record, each applicable, observed in every declared
 *               environment, and covering it (a measurement, showcase or live check never counts)
 *   partial     applicable checks cover part of it (a `partial` gap, or a declared environment not observed)
 *   unverified  nothing applicable covers it
 *
 * Maturity, per entity kind:
 * - pattern / workflow:
 *     proven        ⇔ code refs ∧ ≥ 1 invariant ∧ every invariant verified ∧ no fresh failing,
 *                     incomplete or expected-failure observation in the record
 *     demonstrated  ⇔ code refs ∧ some applicable evidence with a stated scope: a machine check
 *                     covering an invariant or a claim, a showcase whose executed check passed, an
 *                     applicable measurement or live check
 *     implemented   ⇔ code refs, nothing applicable
 *     planned       ⇔ no code refs
 *   No invariants → never proven: an absence of claims is not proof.
 * - principle: a principle is applied, not built. `demonstrated` ⇔ applicable conformance evidence (a
 *   conformance check, or a machine check with a stated scope); otherwise `planned`.
 *
 * "proven" means: verified against the record's declared invariants by applicable evidence. It is not
 * mathematical proof and not a claim of universal correctness.
 *
 * Verification HEALTH is reported beside maturity and never folded into it.
 *
 * Every declared evidence also gets ONE decision (`EvidenceDecision`), made here and nowhere
 * else: the projection serializes it and every surface reads it, so no consumer reconstructs
 * applicability from invariant coverage, health and observations.
 */
import {
	globalInvariantId,
	type KeyedInvariant,
	type LedgerObservation,
	type LedgerResult,
	MACHINE_EVIDENCE_KINDS,
	type PatternEvidence,
	type PatternEvidenceKind,
} from './evidence-model.ts';

export const DERIVED_MATURITIES = ['planned', 'implemented', 'demonstrated', 'proven'] as const;
export type DerivedMaturity = (typeof DERIVED_MATURITIES)[number];

export const HEALTH_STATES = [
	'failed',
	'incomplete',
	'expected-failure',
	'skipped',
	'stale',
	'not-run',
	'unavailable',
	'missing-file',
	'invalid-observation',
	'unverified-showcase',
	'unscoped',
] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

export const INVARIANT_STATUSES = ['verified', 'partial', 'unverified', 'failing'] as const;
export type InvariantStatus = (typeof INVARIANT_STATUSES)[number];

/**
 * What the derivation decided about one declared evidence, in one vocabulary. Applicable decisions
 * first, then the health states (one name per concept: a non-applicable decision IS its health state).
 * - `verifies`            applicable machine check that fully verifies ≥ 1 invariant (alone, or as a
 *                         member of a reviewed combined group)
 * - `partially-verifies`  applicable machine check covering invariants, none of them fully
 * - `supports-claims`     applicable machine check with stated claims and no invariant coverage
 * - `demonstrates`        applicable non-machine evidence: a showcase through its passing check
 *                         (`via`), a measurement, a live check, a conformance review. It shows the
 *                         behaviour under stated conditions; it never verifies an invariant.
 * - `unscoped`            passed, but declares no scope, so it counts for nothing
 * - the remaining HEALTH_STATES: not applicable, for that reason
 */
export const EVIDENCE_DECISIONS = [
	'verifies',
	'partially-verifies',
	'supports-claims',
	'demonstrates',
	...HEALTH_STATES,
] as const;
export type EvidenceDecisionState = (typeof EVIDENCE_DECISIONS)[number];

export interface EvidenceDecision {
	/** Global evidence ref (`<record>/<slug>`). */
	evidence: string;
	kind: PatternEvidenceKind;
	decision: EvidenceDecisionState;
	/** Counts toward maturity: applicable and scoped. */
	counts: boolean;
	/** This evidence's own recorded result (`none` = no observation of it; a showcase has none). */
	result: LedgerResult | 'none';
	/** A showcase: the check it is judged through, and that check's decision. */
	via?: { evidence: string; decision: EvidenceDecisionState };
	/** Invariants (global ids) it fully verifies / only partly verifies. */
	verifies: string[];
	partial: string[];
	/** Environments the runner observed, and declared ones it did not. */
	observed: string[];
	unobserved: string[];
}

export interface EvidenceCurrentIdentity {
	identity: string;
	missing: string[];
}

export interface MaturityInput {
	record: string;
	kind: 'pattern' | 'workflow' | 'principle';
	hasCode: boolean;
	/** The record's own keyed invariants. */
	invariants: KeyedInvariant[];
	/** Invariants inherited from its generalization chain, with their origin record. */
	inherited: { origin: string; invariant: KeyedInvariant }[];
	/** Evidence declared on THIS record (a generalization's evidence is never passed in). */
	evidence: PatternEvidence[];
	/** VALID observations (see `validateLedger`); others are passed as `invalid`. */
	observations: readonly LedgerObservation[];
	invalid?: ReadonlyMap<string, string[]>;
	/** Today's identity per evidence ref (recomputed, never read from the ledger). */
	currentIdentity: (evidence: PatternEvidence) => EvidenceCurrentIdentity;
	/** Today's text digest per global invariant id. */
	currentDigest: (invariant: string) => string | undefined;
}

export interface HealthFinding {
	evidence: string;
	state: HealthState;
	detail: string;
}

export interface InvariantDerivation {
	invariant: string;
	inherited: boolean;
	status: InvariantStatus;
	by: string[];
	gap?: string;
}

export interface MaturityDerivation {
	record: string;
	maturity: DerivedMaturity;
	/** Why this maturity and not the next one up, in words. */
	reason: string;
	invariants: InvariantDerivation[];
	health: HealthFinding[];
	/** One decision per declared evidence, in declaration order. */
	evidence: EvidenceDecision[];
}

const isMachine = (kind: PatternEvidenceKind) => MACHINE_EVIDENCE_KINDS.includes(kind);
const BLOCKING: readonly string[] = ['failed', 'incomplete', 'expected-failure'];

export function deriveMaturity(input: MaturityInput): MaturityDerivation {
	const health: HealthFinding[] = [];
	const byRef = new Map(input.observations.map((o) => [o.evidence, o]));
	const applicable = new Set<string>();
	/** Fresh observations whose result blocks: failed, incomplete, expected failure. */
	const blocking = new Set<string>();
	/** Declared environments the runner did not observe, per evidence ref. */
	const unobserved = new Map<string, string[]>();

	for (const evidence of input.evidence) {
		if (evidence.kind === 'showcase') continue; // judged through its verifiedBy check below
		if (evidence.covers.length === 0 && (evidence.claims ?? []).length === 0) {
			health.push({ evidence: evidence.ref, state: 'unscoped', detail: evidence.note ?? 'declares no scope' });
		}
		const problems = input.invalid?.get(evidence.ref);
		if (problems && problems.length > 0) {
			health.push({ evidence: evidence.ref, state: 'invalid-observation', detail: problems.join('; ') });
			continue;
		}
		const current = input.currentIdentity(evidence);
		if (current.missing.length > 0) {
			health.push({ evidence: evidence.ref, state: 'missing-file', detail: `missing: ${current.missing.join(', ')}` });
			continue;
		}
		const observation = byRef.get(evidence.ref);
		if (!observation) {
			// A missing result is never a success.
			health.push({ evidence: evidence.ref, state: 'not-run', detail: 'no recorded execution' });
			continue;
		}
		const stale =
			observation.contentIdentity !== current.identity
				? observation.observed.endpoint
					? `observed against ${observation.observed.endpoint} (${observation.observed.deployment ?? 'deployment unknown'}): a deployment's result does not verify these files`
					: 'the files, packages or declaration it verified changed since it ran'
				: Object.entries(observation.invariantDigests).find(([id, digest]) => input.currentDigest(id) !== digest)
					? `the meaning of ${Object.entries(observation.invariantDigests).find(([id, digest]) => input.currentDigest(id) !== digest)?.[0]} changed since it ran: reassess`
					: null;
		if (stale) {
			health.push({ evidence: evidence.ref, state: 'stale', detail: stale });
			continue;
		}
		if (observation.result !== 'passed') {
			if (BLOCKING.includes(observation.result)) blocking.add(evidence.ref);
			health.push({
				evidence: evidence.ref,
				state: observation.result as HealthState,
				detail:
					[...observation.failures, ...observation.missing.map((id) => `did not run: ${id}`)].join('; ') ||
					observation.limitation ||
					observation.result,
			});
			continue;
		}
		const notObserved = evidence.environments.filter((env) => !observation.observed.environments.includes(env));
		if (notObserved.length > 0) unobserved.set(evidence.ref, notObserved);
		applicable.add(evidence.ref);
	}
	// A showcase counts only through a check that itself counts: applicable AND scoped. A check that
	// passes but declares no scope shows nothing about the route.
	const declaresScope = (evidence: PatternEvidence | undefined) =>
		evidence !== undefined && (evidence.covers.length > 0 || (evidence.claims ?? []).length > 0);
	for (const evidence of input.evidence) {
		if (evidence.kind !== 'showcase') continue;
		const check = evidence.verifiedBy ? `${input.record}/${evidence.verifiedBy}` : undefined;
		const checked = check ? input.evidence.find((entry) => entry.ref === check) : undefined;
		if (check && applicable.has(check) && declaresScope(checked)) applicable.add(evidence.ref);
		else {
			health.push({
				evidence: evidence.ref,
				state: 'unverified-showcase',
				detail: !check
					? 'no executed check of the route'
					: applicable.has(check)
						? `its check ${check} passed but declares no scope (no covers, no claims), so it shows nothing about the route`
						: `its check ${check} has no applicable passing result`,
			});
		}
	}

	const all = [
		...input.invariants.map((invariant) => ({ id: `${input.record}#${invariant.key}`, invariant, inherited: false })),
		...input.inherited.map(({ origin, invariant }) => ({
			id: `${origin}#${invariant.key}`,
			invariant,
			inherited: true,
		})),
	];
	const coverageOf = (evidence: PatternEvidence, id: string) =>
		evidence.covers.find((covered) => globalInvariantId(input.record, covered.invariant) === id);

	const invariants: InvariantDerivation[] = all.map(({ id, invariant, inherited }) => {
		const covering = input.evidence.filter((evidence) => isMachine(evidence.kind) && coverageOf(evidence, id));
		const failing = covering.filter((evidence) => blocking.has(evidence.ref));
		if (failing.length > 0) {
			return { invariant: id, inherited, status: 'failing', by: failing.map((evidence) => evidence.ref) };
		}
		const live = covering.filter((evidence) => applicable.has(evidence.ref));
		const gapOf = (evidence: PatternEvidence) => {
			const parts = [
				coverageOf(evidence, id)?.partial,
				unobserved.has(evidence.ref) ? `declared ${unobserved.get(evidence.ref)?.join(', ')} not observed` : undefined,
			];
			return parts.filter(Boolean).join('; ');
		};
		const full = live.filter((evidence) => gapOf(evidence) === '');
		if (full.length > 0)
			return { invariant: id, inherited, status: 'verified', by: full.map((evidence) => evidence.ref) };
		// A reviewed group: only the origin record's own groups for own invariants (never inherited).
		const group = !inherited ? invariant.combined : undefined;
		if (group) {
			// Re-checked here, not only at parse time: the derivation never trusts a group it cannot see whole.
			const members = group.evidence.map((slug) => input.evidence.find((evidence) => evidence.id === slug));
			const complete =
				members.length >= 2 &&
				new Set(group.evidence).size === group.evidence.length &&
				members.every(
					(member) =>
						member &&
						isMachine(member.kind) &&
						applicable.has(member.ref) &&
						coverageOf(member, id) &&
						!unobserved.has(member.ref),
				);
			if (complete) {
				return { invariant: id, inherited, status: 'verified', by: members.map((member) => member?.ref as string) };
			}
		}
		if (live.length > 0) {
			return {
				invariant: id,
				inherited,
				status: 'partial',
				by: live.map((evidence) => evidence.ref),
				gap: live.map(gapOf).join('; '),
			};
		}
		return { invariant: id, inherited, status: 'unverified', by: [] };
	});

	const scoped = (evidence: PatternEvidence) =>
		!isMachine(evidence.kind) || evidence.covers.length > 0 || (evidence.claims ?? []).length > 0;
	const anyApplicable = input.evidence.some((evidence) => applicable.has(evidence.ref) && scoped(evidence));
	const notVerified = invariants.filter((entry) => entry.status !== 'verified');

	const decisionOf = (evidence: PatternEvidence): EvidenceDecision => {
		const observation = byRef.get(evidence.ref);
		const finding = [...health]
			.reverse()
			.find((entry) => entry.evidence === evidence.ref && entry.state !== 'unscoped');
		const verifies = invariants
			.filter((i) => i.status === 'verified' && i.by.includes(evidence.ref))
			.map((i) => i.invariant);
		const isApplicable = applicable.has(evidence.ref);
		// Covered, not fully verified by this check: also when another check verifies it.
		const partial = isApplicable
			? invariants
					.filter((i) => i.status !== 'failing' && !verifies.includes(i.invariant) && coverageOf(evidence, i.invariant))
					.map((i) => i.invariant)
			: [];
		const decision: EvidenceDecisionState = !isApplicable
			? (finding?.state ?? 'not-run')
			: !isMachine(evidence.kind)
				? 'demonstrates'
				: verifies.length > 0
					? 'verifies'
					: partial.length > 0
						? 'partially-verifies'
						: (evidence.claims ?? []).length > 0
							? 'supports-claims'
							: 'unscoped';
		const check =
			evidence.kind === 'showcase' && evidence.verifiedBy ? `${input.record}/${evidence.verifiedBy}` : undefined;
		const checkEvidence = check ? input.evidence.find((entry) => entry.ref === check) : undefined;
		return {
			evidence: evidence.ref,
			kind: evidence.kind,
			decision,
			counts: isApplicable && scoped(evidence),
			result: observation?.result ?? 'none',
			...(check
				? { via: { evidence: check, decision: checkEvidence ? decisionOf(checkEvidence).decision : 'not-run' } }
				: {}),
			verifies,
			partial,
			observed: observation && isApplicable ? [...observation.observed.environments] : [],
			unobserved: unobserved.get(evidence.ref) ?? [],
		};
	};
	const decisions = input.evidence.map(decisionOf);

	if (input.kind === 'principle') {
		const conformance = input.evidence.some(
			(evidence) =>
				applicable.has(evidence.ref) &&
				(evidence.kind === 'conformance-check' || (isMachine(evidence.kind) && scoped(evidence))),
		);
		return {
			record: input.record,
			maturity: conformance ? 'demonstrated' : 'planned',
			reason: conformance
				? 'conformance evidence shows an implementation following it; a principle is applied, never "implemented" or "proven"'
				: 'stated; no applicable conformance evidence',
			invariants,
			health,
			evidence: decisions,
		};
	}
	let maturity: DerivedMaturity;
	let reason: string;
	if (!input.hasCode) {
		maturity = 'planned';
		reason = 'no code refs';
	} else if (invariants.length > 0 && notVerified.length === 0 && blocking.size === 0) {
		maturity = 'proven';
		reason = `every invariant (${invariants.length}, ${invariants.filter((entry) => entry.inherited).length} inherited) is verified by applicable evidence`;
	} else if (anyApplicable) {
		maturity = 'demonstrated';
		reason =
			invariants.length === 0
				? 'shown working by applicable evidence; it declares no invariant, so it cannot be proven'
				: blocking.size > 0 && notVerified.length === 0
					? 'every invariant verified, but a current check fails or is incomplete'
					: `shown working; ${notVerified.length} of ${invariants.length} invariants not verified`;
	} else {
		maturity = 'implemented';
		reason = 'code exists; no applicable evidence with a stated scope';
	}
	return { record: input.record, maturity, reason, invariants, health, evidence: decisions };
}
