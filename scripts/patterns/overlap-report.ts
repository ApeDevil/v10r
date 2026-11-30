/**
 * `bun run patterns:overlap` — prints the advisory overlap report (`pattern-library/overlap-report.ts`)
 * for the committed registry. Review candidates only; never part of `validate`, never a failure.
 * `--out <file>` writes it instead (a snapshot for a review, not a maintained document).
 */
import { writeFileSync } from 'node:fs';
import { loadRegistry } from '../../pattern-library/load.ts';
import { overlapReport } from '../../pattern-library/overlap-report.ts';

const { registry, error } = loadRegistry();
if (!registry) {
	console.error(`[patterns:overlap] the registry did not load: ${error}`);
	process.exit(1);
}
const report = overlapReport(registry);
const at = process.argv.indexOf('--out');
if (at > 0 && process.argv[at + 1]) writeFileSync(process.argv[at + 1], report);
else process.stdout.write(report);
