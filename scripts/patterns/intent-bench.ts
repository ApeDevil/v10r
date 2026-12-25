import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadRegistry } from '../../pattern-library/load.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import { answerIntent, INTENT_SETS } from './intent-answers.ts';

const argument = (name: string) => {
	const at = process.argv.indexOf(name);
	return at > 0 ? process.argv[at + 1] : undefined;
};

const { registry, error } = loadRegistry();
if (!registry) throw new Error(error ?? 'registry did not load');
const library = registry;

type Row = ReturnType<typeof answerIntent>;

const share = (part: number, whole: number) =>
	whole === 0 ? '-' : `${part}/${whole} ${((100 * part) / whole).toFixed(1)}%`;

function summarize(rows: Row[]) {
	const answerable = rows.filter((row) => row.outcome === 'resolved');
	const adopted = rows.filter((row) => row.chosen !== null);
	const of = (outcome: string) => rows.filter((row) => row.outcome === outcome);
	return {
		first: share(answerable.filter((row) => row.rank === 1).length, answerable.length),
		searchFirst: share(
			answerable.filter((row) => row.searchFirst !== null && row.expected.includes(row.searchFirst)).length,
			answerable.length,
		),
		top5: share(answerable.filter((row) => row.rank !== null && row.rank <= 5).length, answerable.length),
		adoptionPrecision: share(adopted.filter((row) => !row.wrongAdoption).length, adopted.length),
		ambiguousAdopted: share(of('ambiguous').filter((row) => row.chosen !== null).length, of('ambiguous').length),
		negativeAdopted: share(of('none').filter((row) => row.chosen !== null).length, of('none').length),
	};
}

const names = argument('--sets')?.split(',') ?? Object.keys(INTENT_SETS);
const report: Record<string, { summary: Record<string, unknown>; rows: Omit<Row, 'ms'>[] }> = {};
const times: number[] = [];
for (const name of names) {
	const rows = INTENT_SETS[name]().map((entry) => answerIntent(library, entry));
	times.push(...rows.map((row) => row.ms));
	const strata = [...new Set(rows.map((row) => row.stratum))];
	report[name] = {
		summary: {
			all: summarize(rows),
			...(strata.length > 1
				? Object.fromEntries(
						strata.map((stratum) => [stratum, summarize(rows.filter((row) => row.stratum === stratum))]),
					)
				: {}),
		},
		rows: rows.map(({ ms: _ms, ...row }) => row),
	};
	console.log(name);
	console.table(report[name].summary);
	if (process.argv.includes('--misses'))
		for (const row of rows.filter((row) => row.wrongAdoption || (row.outcome === 'resolved' && row.rank !== 1)))
			console.log(
				`  ${row.id} [${row.status}] first ${row.first}, want ${row.expected.join('|') || row.outcome} (rank ${row.rank})${row.wrongAdoption ? ' WRONG ADOPTION' : ''}`,
			);
}
times.sort((a, b) => a - b);
console.log(
	`median ${times[Math.floor(times.length / 2)].toFixed(2)} ms per request, ${registry.patterns.length} records, ${registryDigest(registry)}`,
);
const target = argument('--write');
if (target)
	writeFileSync(
		resolve(target),
		`${JSON.stringify({ registryDigest: registryDigest(registry), ...report }, null, '\t')}\n`,
	);
