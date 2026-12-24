import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const COMPARISON_SOURCES = [
	'src/lib/server/perf/external-comparison.ts',
	'src/lib/server/perf/velociraptor-arm.ts',
	'scripts/perf/external-comparison/cockatiel-arm.ts',
	'scripts/perf/external-comparison/observe-arm.ts',
	'scripts/perf/external-comparison/package.json',
	'scripts/perf/external-comparison/bun.lock',
];

export function comparisonSourcesDigest(repository: string): string {
	const digest = createHash('sha256');
	for (const path of COMPARISON_SOURCES) digest.update(`${path}\0`).update(readFileSync(join(repository, path)));
	return digest.digest('hex');
}
