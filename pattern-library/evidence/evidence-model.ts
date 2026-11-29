/**
 * The evidence model (POE Slice 5, D-08) — PROTOTYPE on three records, not yet the registry's.
 *
 * A test reference is not proof that a pattern works. A passing test is evidence only for the
 * behaviour it verifies, in the implementation it ran against. So the model keeps apart:
 *
 * 1. reference      — `PatternEvidence.ref`: which artefact (a test file and the tests in it, a route)
 * 2. type           — `PatternEvidence.kind` (`PATTERN_EVIDENCE_KINDS`)
 * 3. scope          — `PatternEvidence.covers`: the invariant keys it verifies (fully or partly) and
 *                     any other claim (capability, integration, infrastructure, security, performance,
 *                     environment); never inferred from the file being referenced
 * 4. result         — the generated `VerificationLedger` (`verification-ledger.json`), never authored
 * 5. provenance     — `LedgerEntry.provenance`: a cloud session run, a local container run, or a person
 * 6. content identity — `LedgerEntry.contentIdentity`: a hash of the bounded file set the result is
 *                     about (`content-identity.ts`)
 * 7. freshness      — the recorded identity equals today's, and every covered invariant's text digest
 *                     equals today's
 * 8. applicability  — fresh, passed, about this record (or an explicitly justified shared scope)
 * 9. derived maturity — `deriveMaturity` (`derive-maturity.ts`); no record states its own
 *
 * Invariants get a stable key scoped to their record (`asset-production-engine#same-bytes`): the
 * identity survives reordering, and a changed text changes its digest, which makes every result
 * recorded against the old text stale until it is reassessed. Inherited invariants keep their
 * origin key: evidence for a generalization never proves a specialization, unless an entry of the
 * specialization declares a shared scope with the reason.
 *
 * Framework-free and filesystem-free; the gate script does the I/O.
 */

export const PATTERN_EVIDENCE_KINDS = [
	/** A vitest test, in-process. Machine-verifiable. */
	'unit-test',
	/** A vitest test against a database (PGlite). Machine-verifiable. */
	'db-test',
	/** A Playwright run against the app. Machine-verifiable. */
	'browser-test',
	/** A procedure executed end to end with its outcome checked (workflows). Machine-verifiable. */
	'workflow-run',
	/** Numbers recorded under stated conditions. Demonstrates; proves no invariant. */
	'measurement',
	/** A showcase route: demonstrates only when an executed check of it passed (`verifiedBy`). */
	'showcase',
	/** A person ran it live and recorded what they saw. Demonstrates; never machine proof. */
	'live-check',
	/** A review that an implementation follows a principle (principles only). */
	'conformance-check',
] as const;
export type PatternEvidenceKind = (typeof PATTERN_EVIDENCE_KINDS)[number];

/** Kinds whose passing result can verify an invariant. */
export const MACHINE_EVIDENCE_KINDS: readonly PatternEvidenceKind[] = [
	'unit-test',
	'db-test',
	'browser-test',
	'workflow-run',
];

/** Claims beyond invariants that a check can verify; reported, never turned into maturity. */
export const EVIDENCE_SCOPES = [
	'capability',
	'integration',
	'infrastructure',
	'security',
	'performance',
	'environment',
] as const;
export type EvidenceScope = (typeof EVIDENCE_SCOPES)[number];

export interface InvariantCoverage {
	/** `<record>#<key>`: own invariants by their record, inherited ones by their ORIGIN record. */
	invariant: string;
	/** A partial check names what it leaves out; partial coverage never proves the invariant. */
	partial?: string;
}

export interface PatternEvidence {
	/** Stable within the record: `<record>/<slug>`. */
	id: string;
	record: string;
	kind: PatternEvidenceKind;
	/** The artefact: a file (and, for a test file, the tests in it by title) or a route. */
	ref: { path: string; tests?: string[] };
	covers: {
		invariants: InvariantCoverage[];
		/** Other claims, each in words, by scope. */
		claims?: { scope: EvidenceScope; claim: string }[];
	};
	/** Where it runs (`node`, `bun`, `pglite`, `browser`, `worker`, …): what its result is about. */
	environments: string[];
	/** Files beyond the record's code refs that the verified behaviour depends on. */
	dependsOn?: string[];
	/** A showcase is evidence only through an executed check of it. */
	verifiedBy?: string;
	/**
	 * Counts for another record's invariant only with a stated reason, e.g. the specialization runs
	 * the very module the generalization's check exercises.
	 */
	sharedScope?: { why: string };
	note?: string;
}

export interface KeyedInvariant {
	key: string;
	text: string;
}

/** The prototype's authored file: keyed invariants and evidence, per record. */
export interface EvidenceDeclaration {
	format: 1;
	note: string;
	records: Record<string, { invariants: KeyedInvariant[]; evidence: PatternEvidence[] }>;
}

export const LEDGER_RESULTS = [
	'passed',
	'failed',
	'skipped',
	/** The check exists but did not run in the recorded execution. */
	'not-run',
	/** The runner for this kind is not part of the gate (e.g. Playwright, a person). */
	'unavailable',
	/** Only `.fails` tests matched: an expected failure is not proof. */
	'expected-failure',
] as const;
export type LedgerResult = (typeof LEDGER_RESULTS)[number];

export interface LedgerEntry {
	evidence: string;
	record: string;
	kind: PatternEvidenceKind;
	result: LedgerResult;
	tests: { passed: number; failed: number; skipped: number; expectedFailures: number };
	failures: string[];
	covers: PatternEvidence['covers'];
	environment: { runner: string; runtime: string; platform: string; environments: string[] };
	executedAt: string;
	/** sha256 over the evidence's bounded file set at execution time. */
	contentIdentity: string;
	/** Text digest of every covered invariant at execution time. */
	invariantDigests: Record<string, string>;
	provenance: { by: 'cloud' | 'local' | 'human'; command: string };
	limitation?: string;
}

export interface VerificationLedger {
	format: 1;
	note: string;
	generatedAt: string;
	entries: LedgerEntry[];
}

/** Structural checks of the authored declaration against the registry's invariant texts. */
export function checkDeclaration(
	declaration: EvidenceDeclaration,
	registryInvariants: (record: string) => readonly string[] | undefined,
	/** The registry's `tests` paths per record, for the shared-evidence rule. */
	registryTests?: (record: string) => readonly string[],
): string[] {
	const errors: string[] = [];
	const ids = new Set<string>();
	for (const [record, entry] of Object.entries(declaration.records)) {
		const texts = registryInvariants(record);
		if (!texts) {
			errors.push(`${record}: not in the registry`);
			continue;
		}
		const keys = new Set<string>();
		for (const invariant of entry.invariants) {
			if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(invariant.key))
				errors.push(`${record}#${invariant.key}: key must be kebab-case`);
			if (keys.has(invariant.key)) errors.push(`${record}#${invariant.key}: duplicate key`);
			keys.add(invariant.key);
			if (!texts.includes(invariant.text)) {
				errors.push(
					`${record}#${invariant.key}: its text is not one of the record's invariants (changed or removed? reassess its evidence)`,
				);
			}
		}
		for (const text of texts) {
			if (!entry.invariants.some((invariant) => invariant.text === text)) {
				errors.push(`${record}: invariant without a key: "${text.slice(0, 60)}…"`);
			}
		}
		for (const evidence of entry.evidence) {
			if (ids.has(evidence.id)) errors.push(`${evidence.id}: duplicate evidence id`);
			ids.add(evidence.id);
			if (evidence.record !== record)
				errors.push(`${evidence.id}: listed under ${record} but names ${evidence.record}`);
			if (!PATTERN_EVIDENCE_KINDS.includes(evidence.kind)) errors.push(`${evidence.id}: unknown kind ${evidence.kind}`);
			if (evidence.kind === 'showcase' && !evidence.verifiedBy) {
				errors.push(`${evidence.id}: a showcase needs "verifiedBy" (the executed check of it) to count at all`);
			}
			for (const covered of evidence.covers.invariants) {
				const [owner, key] = covered.invariant.split('#');
				if (!owner || !key) {
					errors.push(`${evidence.id}: invariant ${covered.invariant} must be <record>#<key>`);
					continue;
				}
				const declared = declaration.records[owner]?.invariants.some((invariant) => invariant.key === key);
				if (!declared) errors.push(`${evidence.id}: covers ${covered.invariant}, which no record declares`);
			}
		}
	}
	// One artefact, several records: allowed, never silently. A test file the registry lists under
	// ANOTHER record (and not this one) counts here only with the stated reason it verifies THIS
	// implementation — this is how a generalization's test is kept from proving a specialization.
	if (registryTests) {
		for (const [record, entry] of Object.entries(declaration.records)) {
			const own = registryTests(record);
			for (const evidence of entry.evidence) {
				if (own.includes(evidence.ref.path) || evidence.sharedScope?.why) continue;
				const owners = Object.keys(declaration.records).filter(
					(other) => other !== record && registryTests(other).includes(evidence.ref.path),
				);
				if (owners.length > 0) {
					errors.push(
						`${evidence.id}: ${evidence.ref.path} is ${owners.join(', ')}'s test; shared evidence needs "sharedScope.why"`,
					);
				}
			}
		}
	}
	return errors;
}
