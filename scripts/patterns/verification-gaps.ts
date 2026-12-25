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
	type PartialAssessment,
	partialGuarantees,
	partialReport,
} from '../../pattern-library/evidence/partial-guarantees.ts';
import type { VerificationProjection } from '../../pattern-library/evidence/projection.ts';
import { type GapAssessment, gapReport, verificationGaps } from '../../pattern-library/evidence/verification-gaps.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import type { Registry } from '../../pattern-library/schema.ts';
import { authoredRegistry, declaredEvidence } from './evidence-inputs.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const EVIDENCE = join(ROOT, 'pattern-library', 'evidence');
const readEvidence = <T>(file: string) => JSON.parse(readFileSync(join(EVIDENCE, file), 'utf8')) as T;

const registry = authoredRegistry(ROOT);
const projection = readEvidence<VerificationProjection>('verification-projection.json');
if (projection.registry !== registryDigest(registry)) {
	console.error(
		'[patterns:gaps] the projection is of another registry: run `bun run patterns:evidence --derive` first',
	);
	process.exit(1);
}

const asJson = process.argv.includes('--json');
const rendered = <T>(inventory: T, report: (inventory: T) => string) =>
	asJson ? `${JSON.stringify(inventory, null, '\t')}\n` : report(inventory);

const git = (...command: string[]) =>
	execFileSync('git', command, { cwd: ROOT, encoding: 'utf8', maxBuffer: 2 ** 28 }).trim();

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

function requestedReport(): string {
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
const at = process.argv.indexOf('--out');
if (at > 0 && process.argv[at + 1]) writeFileSync(process.argv[at + 1], report);
else process.stdout.write(report);
