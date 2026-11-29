/**
 * POE Slice 5 PROTOTYPE — generate the verification ledger from a real run, then derive maturity.
 *
 *   bun run patterns:evidence            run the declared checks, write the ledger and the derivation
 *   bun run patterns:evidence --derive   re-derive from the committed ledger without running anything
 *
 * The ledger (`pattern-library/evidence/verification-ledger.json`) is GENERATED: every entry comes
 * from this run's vitest JSON report. It is never edited by hand; a result that did not happen is
 * recorded as what it is (not-run, unavailable), never as passed. Browser tests are recorded as
 * `unavailable`: Playwright is not part of this runner. The derivation
 * (`maturity-derivation.json`) recomputes today's content identities, so a ledger older than the
 * code shows as stale without anyone deciding so.
 *
 * It reads the registry and the prototype declaration; it writes nothing else, and no database.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contentIdentity, invariantDigest } from '../../pattern-library/evidence/content-identity.ts';
import { deriveMaturity, type MaturityDerivation } from '../../pattern-library/evidence/derive-maturity.ts';
import {
	checkDeclaration,
	type EvidenceDeclaration,
	type LedgerEntry,
	type PatternEvidence,
	type VerificationLedger,
} from '../../pattern-library/evidence/evidence-model.ts';
import { loadRegistry } from '../../pattern-library/load.ts';
import { graphOf } from '../../pattern-library/pattern-graph.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const DIR = join(ROOT, 'pattern-library', 'evidence');
const DECLARATION = join(DIR, 'prototype-evidence.json');
const LEDGER = join(DIR, 'verification-ledger.json');
const DERIVATION = join(DIR, 'maturity-derivation.json');

interface RegistryRecord {
	id: string;
	kind: 'pattern' | 'workflow' | 'principle';
	invariants?: string[];
	code?: { path: string }[];
	tests?: { path: string }[];
	maturity?: string;
}
const registry = JSON.parse(readFileSync(join(ROOT, 'pattern-library', 'registry.json'), 'utf8')) as {
	patterns: RegistryRecord[];
};
// The specialization chain comes from the graph module, the one walker of relationships.
const loaded = loadRegistry(join(ROOT, 'pattern-library'));
if (!loaded.registry) {
	console.error(`registry: ${loaded.error}`);
	process.exit(1);
}
const graph = graphOf(loaded.registry);
const byId = new Map(registry.patterns.map((record) => [record.id, record]));
const declaration = JSON.parse(readFileSync(DECLARATION, 'utf8')) as EvidenceDeclaration;

const errors = checkDeclaration(
	declaration,
	(id) => byId.get(id)?.invariants ?? (byId.has(id) ? [] : undefined),
	(id) => (byId.get(id)?.tests ?? []).map((test) => test.path),
);
if (errors.length > 0) {
	console.error(`prototype-evidence.json does not match the registry:\n  ${errors.join('\n  ')}`);
	process.exit(1);
}

const codeRefs = (record: string) => (byId.get(record)?.code ?? []).map((ref) => ref.path);
const allEvidence = Object.values(declaration.records).flatMap((entry) => entry.evidence);
const digestOf = (invariant: string): string | undefined => {
	const [owner, key] = invariant.split('#');
	const text = declaration.records[owner]?.invariants.find((entry) => entry.key === key)?.text;
	// Today's text comes from the REGISTRY: a reworded registry invariant no longer matches its key.
	return text && byId.get(owner)?.invariants?.includes(text) ? invariantDigest(text) : undefined;
};
const identityOf = (evidence: PatternEvidence) => contentIdentity(ROOT, codeRefs(evidence.record), evidence);

interface VitestAssertion {
	ancestorTitles: string[];
	title: string;
	status: 'passed' | 'failed' | 'skipped' | 'pending' | 'todo' | 'disabled';
	failureMessages?: string[];
}
interface VitestReport {
	testResults: { name: string; assertionResults: VitestAssertion[] }[];
}

/** Titles declared with `.fails`: vitest reports them passed when they fail as expected. */
function expectedFailureTitles(path: string): Set<string> {
	const source = readFileSync(join(ROOT, path), 'utf8');
	return new Set([...source.matchAll(/\b(?:it|test)\.fails\(\s*(['"`])(.+?)\1/g)].map((match) => match[2]));
}

function runVitest(files: string[]): VitestReport {
	const out = join(mkdtempSync(join(tmpdir(), 'poe-evidence-')), 'report.json');
	const run = spawnSync('bunx', ['vitest', 'run', ...files, '--reporter=json', `--outputFile=${out}`], {
		cwd: ROOT,
		stdio: ['ignore', 'inherit', 'inherit'],
		env: process.env,
	});
	if (!existsSync(out)) {
		console.error(`vitest wrote no report (exit ${run.status}); nothing recorded`);
		process.exit(1);
	}
	return JSON.parse(readFileSync(out, 'utf8')) as VitestReport;
}

function ledgerFor(evidence: PatternEvidence, report: VitestReport | null, executedAt: string): LedgerEntry {
	const base = {
		evidence: evidence.id,
		record: evidence.record,
		kind: evidence.kind,
		covers: evidence.covers,
		executedAt,
		contentIdentity: identityOf(evidence),
		invariantDigests: Object.fromEntries(
			evidence.covers.invariants.map((covered) => [covered.invariant, digestOf(covered.invariant) ?? 'unknown']),
		),
		environment: {
			runner: 'vitest',
			runtime: `node ${process.versions.node}${process.versions.bun ? ` / bun ${process.versions.bun}` : ''}`,
			platform: `${process.platform}-${process.arch}`,
			environments: evidence.environments,
		},
		provenance: {
			by: process.env.CLAUDE_CODE_REMOTE === 'true' ? ('cloud' as const) : ('local' as const),
			command: 'bun run patterns:evidence',
		},
	};
	const none = { passed: 0, failed: 0, skipped: 0, expectedFailures: 0 };
	if (evidence.kind !== 'unit-test' && evidence.kind !== 'db-test') {
		const exists = existsSync(join(ROOT, evidence.ref.path));
		return {
			...base,
			environment: { ...base.environment, runner: 'none' },
			result: exists ? 'unavailable' : 'not-run',
			tests: none,
			failures: [],
			limitation: exists
				? 'Playwright is not part of this runner: the spec exists but was not executed for this ledger'
				: `${evidence.ref.path} does not exist: no check of it has ever executed`,
		};
	}
	const file = report?.testResults.find((result) => result.name.endsWith(evidence.ref.path));
	const wanted = evidence.ref.tests;
	const matched = (file?.assertionResults ?? []).filter(
		(assertion) =>
			!wanted || wanted.some((title) => assertion.title === title || assertion.ancestorTitles.includes(title)),
	);
	// Every declared title must have run: one that matched nothing is a gap, never silently dropped.
	const unmatched = (wanted ?? []).filter(
		(title) =>
			!(file?.assertionResults ?? []).some(
				(assertion) => assertion.title === title || assertion.ancestorTitles.includes(title),
			),
	);
	if (matched.length === 0 || unmatched.length > 0) {
		return {
			...base,
			result: 'not-run',
			tests: none,
			failures: [],
			limitation: file
				? `no executed test matched the declared title(s): ${(unmatched.length > 0 ? unmatched : (wanted ?? [])).join(' | ')}`
				: `${evidence.ref.path} was not in this run's report`,
		};
	}
	const fails = expectedFailureTitles(evidence.ref.path);
	const tests = { ...none };
	const failures: string[] = [];
	for (const assertion of matched) {
		if (fails.has(assertion.title)) tests.expectedFailures++;
		else if (assertion.status === 'passed') tests.passed++;
		else if (assertion.status === 'failed') {
			tests.failed++;
			failures.push(
				`${[...assertion.ancestorTitles, assertion.title].join(' › ')}: ${(assertion.failureMessages ?? [])[0]?.split('\n')[0] ?? 'failed'}`,
			);
		} else tests.skipped++;
	}
	const result: LedgerEntry['result'] =
		tests.failed > 0
			? 'failed'
			: tests.passed > 0 && tests.skipped === 0
				? 'passed'
				: tests.passed > 0
					? 'skipped' // a partly skipped check is not a full pass of what it declares
					: tests.expectedFailures > 0
						? 'expected-failure'
						: 'skipped';
	return { ...base, result, tests, failures };
}

const deriveOnly = process.argv.includes('--derive');
let ledger: VerificationLedger;
if (deriveOnly) {
	ledger = JSON.parse(readFileSync(LEDGER, 'utf8')) as VerificationLedger;
} else {
	const files = [
		...new Set(
			allEvidence
				.filter((evidence) => evidence.kind === 'unit-test' || evidence.kind === 'db-test')
				.map((evidence) => evidence.ref.path),
		),
	];
	const executedAt = new Date().toISOString();
	const report = runVitest(files);
	ledger = {
		format: 1,
		note: 'GENERATED by `bun run patterns:evidence` from a real vitest run. Never edit by hand: a result is what the runner reported, a check that did not run is not-run or unavailable, and a missing entry is never a pass.',
		generatedAt: executedAt,
		entries: allEvidence
			.filter((evidence) => evidence.kind !== 'showcase')
			.map((evidence) => ledgerFor(evidence, report, executedAt)),
	};
	writeFileSync(LEDGER, `${JSON.stringify(ledger, null, '\t')}\n`);
}

const identities = new Map(allEvidence.map((evidence) => [evidence.id, identityOf(evidence)]));
const derivations: (MaturityDerivation & { registryMaturity: string | null })[] = [];
for (const [record, entry] of Object.entries(declaration.records)) {
	const registryRecord = byId.get(record);
	if (!registryRecord) continue;
	const inherited: { origin: string; invariant: { key: string; text: string } }[] = [];
	for (const parent of graph.generalizations(record)) {
		const parentDeclared = declaration.records[parent];
		if (!parentDeclared) {
			console.error(`${record} specializes ${parent}, which has no keyed invariants in the prototype`);
			process.exit(1);
		}
		inherited.push(...parentDeclared.invariants.map((invariant) => ({ origin: parent, invariant })));
	}

	derivations.push({
		...deriveMaturity({
			record,
			kind: registryRecord.kind,
			hasCode: (registryRecord.code ?? []).length > 0,
			invariants: entry.invariants,
			inherited,
			evidence: entry.evidence,
			ledger: ledger.entries,
			currentIdentity: (id) => identities.get(id),
			currentDigest: digestOf,
		}),
		registryMaturity: registryRecord.maturity ?? null,
	});
}
writeFileSync(
	DERIVATION,
	`${JSON.stringify({ format: 1, note: "GENERATED by `bun run patterns:evidence` from the ledger and today's files. registryMaturity is the hand-set label this derivation would replace.", ledgerGeneratedAt: ledger.generatedAt, records: derivations }, null, '\t')}\n`,
);

for (const derivation of derivations) {
	const verified = derivation.invariants.filter((invariant) => invariant.status === 'verified').length;
	console.log(
		`${derivation.record}: derived ${derivation.maturity} (registry says ${derivation.registryMaturity}); ${verified}/${derivation.invariants.length} invariants verified; ${derivation.health.length} health findings`,
	);
	console.log(`  ${derivation.reason}`);
	for (const finding of derivation.health)
		console.log(`  health: ${finding.state} ${finding.evidence} — ${finding.detail}`);
}
