/**
 * How every text surface states a record's maturity, its verification health and its evidence: one
 * wording for the MCP cards, the generated pages, the agent skills and the explorer, so humans and
 * agents read the same thing. Reads the generated projection only (`verificationOf`), never the
 * ledger, the filesystem or Vitest.
 */
import type { PatternRecord, Registry } from '../schema.ts';
import { verificationOf } from '../schema.ts';
import type { EvidenceDecisionState, InvariantStatus } from './derive-maturity.ts';
import { globalInvariantId, type KeyedInvariant } from './evidence-model.ts';
import type { RecordVerification } from './projection.ts';

/** What "proven" means, stated wherever the word is explained. */
export const PROVEN_MEANING =
	'proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness';

/** `3 not-run · 1 stale`, or `healthy` when nothing needs attention. */
export function healthSummary(verification: RecordVerification | undefined): string {
	if (!verification) return 'unassessed';
	const counts = new Map<string, number>();
	for (const finding of verification.health) counts.set(finding.state, (counts.get(finding.state) ?? 0) + 1);
	return counts.size === 0 ? 'healthy' : [...counts].map(([state, count]) => `${count} ${state}`).join(' · ');
}

/** `demonstrated (health: 2 not-run)`; the grade and its health always travel together. */
export function maturityText(registry: Registry, id: string): string {
	const verification = verificationOf(registry, id);
	if (!verification) return 'unassessed';
	const health = healthSummary(verification);
	return health === 'healthy' ? verification.maturity : `${verification.maturity} (health: ${health})`;
}

/**
 * How each evidence decision reads, on every surface. A demonstration and a claim are never worded
 * as verification; a gap (not executed, unavailable) is never worded as a failure.
 */
export const EVIDENCE_DECISION_TEXT: Record<EvidenceDecisionState, string> = {
	verifies: 'verifies (passed, current)',
	'partially-verifies': 'partially verifies (passed, current)',
	'supports-claims': 'supports claims only (passed, current; covers no invariant)',
	demonstrates: 'demonstrates (not invariant verification)',
	unscoped: 'passed, scope not established (counts for nothing)',
	failed: 'FAILED',
	incomplete: 'FAILED: run incomplete',
	'expected-failure': 'FAILED: known failure',
	skipped: 'partly skipped',
	stale: 'stale',
	'not-run': 'not executed',
	unavailable: 'unavailable here',
	'missing-file': 'missing file',
	'invalid-observation': 'invalid observation',
	'unverified-showcase': 'showcase without a passing check',
};

/** How an invariant's status reads, on every surface. */
export const INVARIANT_STATUS_TEXT: Record<InvariantStatus, string> = {
	verified: 'verified',
	partial: 'partially verified',
	unverified: 'not verified',
	failing: 'FAILING',
};

/** One invariant line with its current verification status and, when partial, what is left out. */
export function invariantLine(registry: Registry, record: string, invariant: KeyedInvariant, origin = record): string {
	const id = globalInvariantId(origin, invariant.key);
	const status = verificationOf(registry, record)?.invariants.find((entry) => entry.invariant === id);
	const mark = status ? INVARIANT_STATUS_TEXT[status.status] : 'unassessed';
	return `- \`${invariant.key}\` [${mark}] ${invariant.text}`;
}

function evidenceState(registry: Registry, record: string, entry: PatternRecord['evidence'][number]): string {
	const current = verificationOf(registry, record)?.evidence.find((item) => item.evidence === `${record}/${entry.id}`);
	if (!current) return 'unassessed';
	if (current.decision === 'stale' && entry.kind === 'live-check')
		return `${current.result} on a deployment, not current proof for this code`;
	return `${EVIDENCE_DECISION_TEXT[current.decision]}${current.via ? ` through ${current.via.evidence}` : ''}`;
}

/** The evidence of a record: what each check covers and claims, and its current result. */
export function evidenceLines(registry: Registry, pattern: PatternRecord): string[] {
	return pattern.evidence.map((entry) => {
		const scope = [
			entry.covers.length > 0
				? `covers ${entry.covers.map((covered) => `${covered.invariant}${covered.partial ? ' (partly)' : ''}`).join(', ')}`
				: '',
			(entry.claims ?? []).length > 0 ? `claims: ${(entry.claims ?? []).map((claim) => claim.claim).join(' ')}` : '',
			entry.covers.length === 0 && (entry.claims ?? []).length === 0 ? 'scope not established' : '',
		].filter(Boolean);
		const tests = entry.tests
			? ` (${entry.tests.length} selected test group${entry.tests.length === 1 ? '' : 's'})`
			: '';
		return `- ${entry.kind} \`${entry.path}\`${tests} — ${evidenceState(registry, pattern.id, entry)}${scope.length > 0 ? ` · ${scope.join(' · ')}` : ''}`;
	});
}

/** The same evidence grouped by result: every check and what it covers, each result stated once. */
export function evidenceByResult(registry: Registry, pattern: PatternRecord): string[] {
	const results = new Map<string, Map<string, Set<string>>>();
	for (const entry of pattern.evidence) {
		const state = evidenceState(registry, pattern.id, entry);
		const checks = results.get(state) ?? new Map<string, Set<string>>();
		results.set(state, checks);
		const check = `${entry.kind} \`${entry.path}\``;
		checks.set(check, new Set([...(checks.get(check) ?? []), ...entry.covers.map((covered) => covered.invariant)]));
	}
	return [...results].map(
		([state, checks]) =>
			`- ${state}: ${[...checks].map(([check, covers]) => (covers.size > 0 ? `${check} covers ${[...covers].join(', ')}` : check)).join('; ')}`,
	);
}

/** Counts of a record's own invariants by status, e.g. `3/6 verified, 2 partial`. */
export function coverageSummary(registry: Registry, pattern: PatternRecord): string {
	const verification = verificationOf(registry, pattern.id);
	if (!verification || verification.invariants.length === 0) return '';
	const total = verification.invariants.length;
	const by = (status: InvariantStatus) => verification.invariants.filter((entry) => entry.status === status).length;
	const parts = [`${by('verified')}/${total} invariants verified`];
	if (by('partial') > 0) parts.push(`${by('partial')} partial`);
	if (by('failing') > 0) parts.push(`${by('failing')} FAILING`);
	return parts.join(', ');
}
