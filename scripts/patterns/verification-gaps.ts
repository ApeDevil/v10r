import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isFingerprinted } from '../../pattern-library/evidence/content-identity.ts';
import {
	freshnessReport,
	type ObservationOrigin,
	uncountedEvidence,
} from '../../pattern-library/evidence/evidence-freshness.ts';
import { laneOf, type VerificationLedger } from '../../pattern-library/evidence/evidence-model.ts';
import {
	type EvidenceRevision,
	evidenceRegressions,
	incomparable,
	regressionReport,
} from '../../pattern-library/evidence/evidence-regression.ts';
import {
	type PartialAssessment,
	partialGuarantees,
	partialReport,
} from '../../pattern-library/evidence/partial-guarantees.ts';
import { buildProjection, type VerificationProjection } from '../../pattern-library/evidence/projection.ts';
import {
	type GapAssessment,
	type GapRisk,
	gapReport,
	verificationGaps,
} from '../../pattern-library/evidence/verification-gaps.ts';
import { graphOf } from '../../pattern-library/pattern-graph.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import type { Registry } from '../../pattern-library/schema.ts';
import { authoredRegistry, declaredEvidence, evidenceIdentities } from './evidence-inputs.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const EVIDENCE = join(ROOT, 'pattern-library', 'evidence');
const readEvidence = <T>(file: string) => JSON.parse(readFileSync(join(EVIDENCE, file), 'utf8')) as T;

const optionValue = (option: string) => {
	const position = process.argv.indexOf(option);
	return position > 0 ? process.argv[position + 1] : undefined;
};
const isComparison = process.argv.includes('--since');

const registry = authoredRegistry(ROOT);
const projection = readEvidence<VerificationProjection>('verification-projection.json');
if (!isComparison && projection.registry !== registryDigest(registry)) {
	console.error(
		'[patterns:gaps] the projection is of another registry: run `bun run patterns:evidence --derive` first',
	);
	process.exit(1);
}

const asJson = process.argv.includes('--json');
const rendered = <T>(inventory: T, report: (inventory: T) => string) =>
	asJson ? `${JSON.stringify(inventory, null, '\t')}\n` : report(inventory);

const git = (...command: string[]) =>
	execFileSync('git', command, { cwd: ROOT, encoding: 'utf8', maxBuffer: 2 ** 28, stdio: 'pipe' }).trim();

function observationOrigins(): (evidence: string) => ObservationOrigin | undefined {
	const ledger = readEvidence<VerificationLedger>('verification-ledger.json');
	const declared = new Map(declaredEvidence(ROOT, registry).map((entry) => [entry.ref, entry]));
	const recordIn = (text: string, id: string) =>
		(JSON.parse(text) as Registry).patterns.find((record) => record.id === id);
	const today = readFileSync(join(ROOT, 'pattern-library', 'registry.json'), 'utf8');
	return (evidence) => {
		const entry = declared.get(evidence);
		const observation = ledger.observations.find(
			(candidate) => candidate.evidence === evidence && entry && candidate.lane === laneOf(entry),
		);
		if (!entry || !observation || observation.observed.endpoint) return undefined;
		const [commit] = git(
			...['log', '--reverse', '--format=%H', '-S', observation.contentIdentity],
			...['--', 'pattern-library/evidence/verification-ledger.json'],
		).split('\n');
		if (!commit) return undefined;
		const now = recordIn(today, entry.record);
		const then = recordIn(git('show', `${commit}:pattern-library/registry.json`), entry.record);
		const named = new Set([entry.path, ...(entry.dependsOn ?? [])]);
		const paths = [...named, ...[now, then].flatMap((record) => record?.code.map((ref) => ref.path) ?? [])];
		const declarationOf = (record: typeof now) =>
			JSON.stringify([record?.code.map((ref) => ref.path), record?.evidence.find(({ id }) => id === entry.id)]);
		return {
			commit,
			date: git('log', '-1', '--format=%as', commit),
			changedFiles: git('diff', '--name-only', commit, '--', ...new Set(paths))
				.split('\n')
				.filter((path) => path && isFingerprinted(path, named)),
			declarationChanged: declarationOf(then) !== declarationOf(now),
		};
	};
}

type Assessed = Record<string, { risk: GapRisk }>;

function revisionFrom(name: string, read: <T>(path: string) => T): EvidenceRevision {
	const risks = Object.entries({
		...read<Assessed>('evidence/partial-assessment.json'),
		...read<Assessed>('evidence/gap-assessment.json'),
	}).map(([invariant, { risk }]) => [invariant, risk] as const);
	return {
		name,
		registry: read('registry.json'),
		projection: read('evidence/verification-projection.json'),
		observations: read<VerificationLedger>('evidence/verification-ledger.json').observations,
		risks: Object.fromEntries(risks),
		reconciled: read<{ entries: EvidenceRevision['reconciled'] }>('reconciliation/manifest.json').entries,
		corrections: read<{ corrections: EvidenceRevision['corrections'] }>('evidence/invariant-corrections.json')
			.corrections,
	};
}

function committedRevision(revision: string): EvidenceRevision {
	const commit = git('rev-parse', '--verify', `${revision}^{commit}`);
	const inLibrary = (path: string) => `pattern-library/${path}`;
	const held = new Set(git('ls-tree', '-r', '--name-only', commit, '--', 'pattern-library').split('\n'));
	return revisionFrom(`\`${commit.slice(0, 8)}\``, (path) =>
		path.endsWith('-assessment.json') && !held.has(inLibrary(path))
			? {}
			: JSON.parse(git('show', `${commit}:${inLibrary(path)}`)),
	);
}

/** Derived from today's files, so a result that went stale shows before anyone records a run. */
function workingTree(): EvidenceRevision {
	const revision = revisionFrom('the working tree', (path) =>
		JSON.parse(readFileSync(join(ROOT, 'pattern-library', path), 'utf8')),
	);
	const identities = evidenceIdentities(ROOT, declaredEvidence(ROOT, registry), registry);
	const absent = Object.values(identities).flatMap(({ missing }) =>
		missing.filter((path) => path.startsWith('node_modules/')),
	);
	if (absent.length > 0) throw new Error(`${[...new Set(absent)].join(', ')} not installed: run \`bun install\` first`);
	const graph = graphOf(registry);
	return {
		...revision,
		registry,
		projection: buildProjection(
			registry,
			readEvidence('verification-ledger.json'),
			(entry) => identities[entry.ref],
			(id) => graph.generalizations(id),
		),
	};
}

function comparison(since: string): string {
	const until = optionValue('--until');
	const base = committedRevision(since);
	const head = until ? committedRevision(until) : workingTree();
	const problems = [...incomparable(base), ...incomparable(head)];
	if (problems.length > 0) throw new Error(problems.join('\n'));
	const regression = evidenceRegressions(base, head);
	if (regression.losses.some((loss) => loss.critical)) process.exitCode = 1;
	return rendered(regression, regressionReport);
}

function comparisonOrExit(): string {
	try {
		const since = optionValue('--since');
		if (!since) throw new Error('--since needs a revision');
		return comparison(since);
	} catch (cause) {
		console.error(`[patterns:gaps] not compared: ${cause instanceof Error ? cause.message : String(cause)}`);
		process.exit(2);
	}
}

function requestedReport(): string {
	if (isComparison) return comparisonOrExit();
	if (process.argv.includes('--freshness')) {
		return rendered(uncountedEvidence(registry, projection, observationOrigins()), (uncounted) =>
			freshnessReport(uncounted, declaredEvidence(ROOT, registry).length),
		);
	}
	if (process.argv.includes('--partial')) {
		const assessments = readEvidence<Record<string, PartialAssessment>>('partial-assessment.json');
		return rendered(partialGuarantees(registry, projection, assessments), partialReport);
	}
	const assessments = readEvidence<Record<string, GapAssessment>>('gap-assessment.json');
	return rendered(verificationGaps(registry, projection, assessments), gapReport);
}

const report = requestedReport();
const out = optionValue('--out');
if (out) writeFileSync(out, report);
else process.stdout.write(report);
