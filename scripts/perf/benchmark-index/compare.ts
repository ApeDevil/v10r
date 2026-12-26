/** `bun run bench:compare [--only <id>,<id>] [--json]`: exit 1 when a count is worse than its baseline, 2 when an id has no count. */

import recorded from './benchmark-index.json';
import { type Benchmark, compareCount } from './benchmark-index.ts';
import { COUNTED_BENCHMARKS } from './counted-benchmarks.ts';

const benchmarks = recorded as Benchmark[];
const at = process.argv.indexOf('--only');
const only = at === -1 ? undefined : (process.argv[at + 1] ?? '').split(',');
const uncounted = only?.filter((id) => !(id in COUNTED_BENCHMARKS)) ?? [];
if (uncounted.length > 0) {
	console.error(`Not compared here: ${uncounted.join(', ')}. See its command in benchmark-index.json.`);
	process.exit(2);
}

const rows = benchmarks.flatMap(({ id, count, revision }) => {
	if (!count || (only && !only.includes(id))) return [];
	const value = COUNTED_BENCHMARKS[id]();
	return [{ id, baseline: count.value, value, outcome: compareCount(count, value), unit: count.unit, revision }];
});
const worse = rows.filter((row) => row.outcome === 'worse');

if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
else {
	for (const { id, baseline, value, outcome, unit, revision } of rows)
		console.log(`${outcome.padEnd(6)} ${id.padEnd(32)} ${value}, baseline ${baseline} at ${revision}: ${unit}`);
	if (!only) {
		console.log('\nNot compared here:');
		for (const { id, kind, command, needs, gate } of benchmarks.filter((row) => !row.count))
			console.log(`  ${id.padEnd(26)} ${kind.padEnd(14)} ${gate ? 'gate  ' : 'advice'} ${command}  [${needs}]`);
	}
	console.log(worse.length > 0 ? `\nWorse: ${worse.map((row) => row.id).join(', ')}` : '\nNothing is worse.');
}
process.exitCode = worse.length > 0 ? 1 : 0;
