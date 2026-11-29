/**
 * The evidence model (POE Slice 5, D-08): what a record claims, what could show it, what actually ran.
 *
 * A test reference is not proof that a pattern works. A passing test is evidence only for the
 * behaviour it asserts, in the implementation and environment it ran against. So nine facets stay
 * apart:
 *
 * 1. reference        — `RegEvidence.path` (+ `tests`: exact Vitest identities inside the file)
 * 2. type             — `RegEvidence.kind` (`PATTERN_EVIDENCE_KINDS`)
 * 3. scope            — `RegEvidence.covers` (invariant keys, full or `partial`) and `claims`; authored by
 *                       reading the assertions, never inferred from a file being referenced
 * 4. result           — a `LedgerObservation` in the generated verification ledger, never authored
 * 5. provenance       — `LedgerObservation.provenance`: the lane, who ran it (cloud, local, human), the command
 * 6. content identity — `LedgerObservation.contentIdentity`: the bounded file set and package versions the
 *                       result is about, captured BEFORE the run (`content-identity.ts`)
 * 7. freshness        — today's identity equals the recorded one, and every covered invariant's text
 *                       digest equals today's
 * 8. applicability    — fresh, valid, passed, observed in the declared environments, about this record
 * 9. derived maturity — `deriveMaturity`; no record states its own
 *
 * The registry is the one authored authority (keyed invariants + evidence declarations). The ledger
 * is generated from runner output; the projection (`projection.ts`) is generated from both.
 *
 * Framework-free and filesystem-free.
 */

export const PATTERN_EVIDENCE_KINDS = [
	/** A Vitest test, in-process. Machine-verifiable (lane `vitest`). */
	'unit-test',
	/** A Vitest test against PGlite. Machine-verifiable (lane `vitest`). */
	'db-test',
	/** A Playwright run against the app. Machine-verifiable (lane `playwright`). */
	'browser-test',
	/** A procedure executed end to end with its outcome checked (workflows). Machine-verifiable. */
	'workflow-run',
	/** Numbers recorded under stated conditions. Demonstrates; verifies no invariant. */
	'measurement',
	/** A showcase route: demonstrates only through a passing executed check of it (`verifiedBy`). */
	'showcase',
	/** A person ran it against a named endpoint and recorded what they saw. Demonstrates; never machine proof. */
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

/**
 * The runner that produces observations for a piece of evidence. A lane never overwrites another
 * lane's results. `bun` is the `bun test` run of `mcp/` (`test:mcp`): a unit test executed by a
 * different runner is still executed, and is recorded from that runner's own report.
 */
export const VERIFICATION_LANES = ['vitest', 'bun', 'playwright', 'live', 'review'] as const;
export type VerificationLane = (typeof VERIFICATION_LANES)[number];

/** Runners other than the default one of a kind. Only a unit test can name one. */
export const EVIDENCE_RUNNERS = ['bun'] as const;
export type EvidenceRunner = (typeof EVIDENCE_RUNNERS)[number];

export function laneOf(evidence: { kind: PatternEvidenceKind; runner?: EvidenceRunner }): VerificationLane {
	const { kind } = evidence;
	if (kind === 'unit-test' && evidence.runner === 'bun') return 'bun';
	if (kind === 'unit-test' || kind === 'db-test') return 'vitest';
	if (kind === 'browser-test') return 'playwright';
	if (kind === 'live-check' || kind === 'measurement' || kind === 'workflow-run') return 'live';
	return 'review';
}

/** Claims beyond invariants that a check can verify; reported, never turned into proof. */
export const EVIDENCE_SCOPES = [
	'capability',
	'integration',
	'infrastructure',
	'security',
	'performance',
	'environment',
] as const;
export type EvidenceScope = (typeof EVIDENCE_SCOPES)[number];

/** Separator of a Vitest full name: describe titles, then the test title. */
export const TEST_IDENTITY_SEPARATOR = ' > ';

/** One invariant of a record, by stable key. `combined` is an explicitly reviewed group of checks. */
export interface KeyedInvariant {
	key: string;
	text: string;
	/**
	 * Complementary checks that together establish the whole invariant although none does alone.
	 * Reviewed once and written down: the members are distinct machine checks of this record (a unit,
	 * database, browser or workflow run; never a measurement, showcase or live check), each covers the
	 * invariant (partially is fine), each has an applicable passing observation in every environment it
	 * declares, and `why` says how the parts add up to the whole. A group is a reviewed conjunction of
	 * named checks, not a proof language: nothing else is inferred from it.
	 */
	combined?: { evidence: string[]; why: string };
}

export interface InvariantCoverage {
	/** An own key (`same-bytes`) or an inherited one by its ORIGIN record (`asset-production-engine#same-bytes`). */
	invariant: string;
	/** What the assertions leave out. A partial check never verifies the invariant on its own. */
	partial?: string;
}

/** One evidence declaration as authored in the registry (`PatternRecord.evidence`). */
export interface RegEvidence {
	/** Kebab-case, unique within the record; globally `<record>/<id>`. */
	id: string;
	kind: PatternEvidenceKind;
	/** A repository file, or a route for a showcase / live check (`/showcases/…`, `https://…`). */
	path: string;
	/** Exact Vitest identities in the file (`describe > test`); a describe selects all under it. Absent = whole file. */
	tests?: string[];
	covers: InvariantCoverage[];
	claims?: { scope: EvidenceScope; claim: string }[];
	/** A unit test run by `bun test` instead of Vitest (lane `bun`). */
	runner?: EvidenceRunner;
	/** Where it is INTENDED to run. What actually ran is observed by the runner, never copied from here. */
	environments: string[];
	/** Files beyond the record's code refs that the verified behaviour runs (fingerprinted with it). */
	dependsOn?: string[];
	/** Installed packages the verified behaviour materially depends on (their versions are fingerprinted). */
	packages?: string[];
	/** Browser checks: the app routes the spec visits and asserts on (a showcase binds to one of them). */
	routes?: string[];
	/** A showcase counts only through a passing executed check of it: the id of that check in this record. */
	verifiedBy?: string;
	/** A showcase that is an ordinary app route (an admin page, an API), not a page under /showcases. */
	appRoute?: true;
	/** Required when an inherited invariant is covered by a file that is also its origin record's evidence. */
	sharedScope?: string;
	note?: string;
}

/** A declared evidence entry with its record attached, as the derivation and the runner see it. */
export interface PatternEvidence extends RegEvidence {
	/** `<record>/<id>`. */
	ref: string;
	record: string;
}

export const globalEvidenceId = (record: string, id: string) => `${record}/${id}`;
/** `asset-production-engine#same-bytes` for an own key of that record, or the inherited id as written. */
export const globalInvariantId = (record: string, key: string) => (key.includes('#') ? key : `${record}#${key}`);

// ─── The generated ledger ──────────────────────────────────────────────────────────────────────

export const LEDGER_RESULTS = [
	'passed',
	/** An ordinary test failed, or a `.fails` test passed (an unexpected pass is a failure). */
	'failed',
	/** The run did not complete the declared scope: module or hook error, interrupted run, a declared identity absent. */
	'incomplete',
	/** Some selected tests were skipped or todo: the scope did not fully run. */
	'skipped',
	/** Selected tests include `.fails` tests that failed as expected: known-broken behaviour is not verification. */
	'expected-failure',
	/** The check exists but nothing of it executed in the recorded run. */
	'not-run',
	/** The lane is not available where the ledger was produced (e.g. no browser lane in that environment). */
	'unavailable',
] as const;
export type LedgerResult = (typeof LEDGER_RESULTS)[number];

export interface ObservationCounts {
	passed: number;
	failed: number;
	/** `.fails` tests that failed, as declared. */
	expectedFailures: number;
	/** `.fails` tests that passed: reported by the runner as a failure. */
	unexpectedPasses: number;
	skipped: number;
	/** Declared identities with no executed test. */
	missing: number;
}

export interface LedgerObservation {
	/** `<record>/<id>`. */
	evidence: string;
	record: string;
	kind: PatternEvidenceKind;
	lane: VerificationLane;
	result: LedgerResult;
	counts: ObservationCounts;
	/** Declared identities that did not execute. */
	missing: string[];
	/** First line of each failure, module error and hook error. */
	failures: string[];
	/** The scope as declared when it ran (a changed declaration changes the content identity). */
	covers: InvariantCoverage[];
	declaredEnvironments: string[];
	/** What actually ran, from the runner — never copied from the declaration. */
	observed: {
		runner: string;
		runtime: string;
		platform: string;
		environments: string[];
		/** Live lane: the endpoint that answered, and which deployment it was (as far as it can be known). */
		endpoint?: string;
		deployment?: string;
	};
	executedAt: string;
	/** Captured before the run; a changed file between capture and recording leaves the observation unbound. */
	contentIdentity: string;
	/** Package versions fingerprinted into the identity (name → version or `missing`). */
	packages: Record<string, string>;
	/** Text digest of every covered invariant (by global id) when it ran. */
	invariantDigests: Record<string, string>;
	provenance: { by: 'cloud' | 'local' | 'human'; command: string };
	/**
	 * The run that produced it (`RunReport.run`): the result, the identities and the invariant digests
	 * all come from that one run's snapshot. Required for the machine lanes.
	 */
	run?: string;
	limitation?: string;
}

export const LEDGER_FORMAT = 2;

export interface VerificationLedger {
	format: typeof LEDGER_FORMAT;
	note: string;
	/** One current observation per (evidence, lane). Superseded observations live in git history. */
	observations: LedgerObservation[];
}

const SHA_PREFIX = /^[0-9a-f]{32}$/;
const DIGEST = /^[0-9a-f]{16}$/;
const PROVENANCE = ['cloud', 'local', 'human'];
export const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Structural and semantic validation of the ledger against today's declarations. An invalid
 * observation is never used: it is reported, and the evidence counts as having no result.
 * Returns the problems per evidence id ('' for ledger-wide problems).
 */
export function validateLedger(
	ledger: unknown,
	declared: ReadonlyMap<string, PatternEvidence>,
): { valid: LedgerObservation[]; problems: Map<string, string[]> } {
	const problems = new Map<string, string[]>();
	const flag = (id: string, problem: string) => problems.set(id, [...(problems.get(id) ?? []), problem]);
	const valid: LedgerObservation[] = [];
	if (typeof ledger !== 'object' || ledger === null || Array.isArray(ledger)) {
		flag('', 'the ledger is not an object');
		return { valid, problems };
	}
	const root = ledger as Record<string, unknown>;
	if (root.format !== LEDGER_FORMAT) {
		flag('', `ledger format ${String(root.format)} is not ${LEDGER_FORMAT}: no observation is used`);
		return { valid, problems };
	}
	if (!Array.isArray(root.observations)) {
		flag('', 'ledger.observations is not an array');
		return { valid, problems };
	}
	const seen = new Map<string, LedgerObservation>();
	for (const raw of root.observations as unknown[]) {
		const o = raw as LedgerObservation;
		const id = typeof o?.evidence === 'string' ? o.evidence : '';
		const errors: string[] = [];
		const evidence = declared.get(id);
		if (!evidence) errors.push('no such evidence is declared in the registry');
		else {
			if (o.record !== evidence.record) errors.push(`owning record ${o.record} is not ${evidence.record}`);
			if (o.kind !== evidence.kind) errors.push(`kind ${o.kind} is not the declared ${evidence.kind}`);
			if (o.lane !== laneOf(evidence))
				errors.push(`lane ${o.lane} cannot observe this ${evidence.kind} (its lane is ${laneOf(evidence)})`);
			if ((o.lane === 'vitest' || o.lane === 'bun' || o.lane === 'playwright') && !RUN_ID.test(o.run ?? '')) {
				errors.push('no run identity: a machine result must name the run whose snapshot it was bound to');
			}
			const covered = new Set(evidence.covers.map((c) => globalInvariantId(evidence.record, c.invariant)));
			for (const invariant of covered) {
				if (!DIGEST.test(o.invariantDigests?.[invariant] ?? '')) errors.push(`no digest for covered ${invariant}`);
			}
		}
		if (!LEDGER_RESULTS.includes(o.result)) errors.push(`result ${String(o.result)} is not a ledger result`);
		const c = o.counts;
		if (
			!c ||
			['passed', 'failed', 'expectedFailures', 'unexpectedPasses', 'skipped', 'missing'].some(
				(k) => !Number.isInteger(c[k as keyof ObservationCounts]) || c[k as keyof ObservationCounts] < 0,
			)
		) {
			errors.push('counts are missing or not non-negative integers');
		} else if (o.result === 'passed') {
			const blocking = c.failed + c.expectedFailures + c.unexpectedPasses + c.skipped + c.missing;
			if (c.passed === 0 || blocking > 0 || (o.failures ?? []).length > 0) {
				errors.push('result "passed" contradicts its counts: a pass needs passed tests and nothing else');
			}
		}
		if (!SHA_PREFIX.test(o.contentIdentity ?? '')) errors.push('content identity is malformed');
		if (!o.observed || typeof o.observed.runner !== 'string' || !Array.isArray(o.observed.environments)) {
			errors.push('observed execution environment is missing');
		}
		if (!o.provenance || !PROVENANCE.includes(o.provenance.by) || typeof o.provenance.command !== 'string') {
			errors.push('provenance is missing or unknown');
		}
		if (Number.isNaN(Date.parse(o.executedAt))) errors.push('executedAt is not a timestamp');
		const key = `${id}\u0000${o.lane}`;
		if (seen.has(key)) {
			errors.push('a second observation for the same evidence and lane: conflicting results are not chosen between');
			const first = seen.get(key) as LedgerObservation;
			const index = valid.indexOf(first);
			if (index >= 0) valid.splice(index, 1);
		}
		if (errors.length > 0) {
			for (const error of errors) flag(id, error);
			continue;
		}
		seen.set(key, o);
		valid.push(o);
	}
	return { valid, problems };
}
