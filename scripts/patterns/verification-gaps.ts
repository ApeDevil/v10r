import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VerificationProjection } from '../../pattern-library/evidence/projection.ts';
import { type GapAssessment, gapReport, verificationGaps } from '../../pattern-library/evidence/verification-gaps.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import { authoredRegistry } from './evidence-inputs.ts';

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

const inventory = verificationGaps(
	registry,
	projection,
	readEvidence<Record<string, GapAssessment>>('gap-assessment.json'),
);
const report = process.argv.includes('--json') ? `${JSON.stringify(inventory, null, '\t')}\n` : gapReport(inventory);
const at = process.argv.indexOf('--out');
if (at > 0 && process.argv[at + 1]) writeFileSync(process.argv[at + 1], report);
else process.stdout.write(report);
