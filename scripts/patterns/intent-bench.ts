import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadRegistry } from '../../pattern-library/load.ts';
import { discover, rankCandidates, select } from '../../pattern-library/planner.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import { scorePatterns } from '../../pattern-library/search.ts';

interface IntentCase {
	id: string;
	stratum: string;
	request: string;
	outcome: 'resolved' | 'ambiguous' | 'none';
	expected: string[];
}

const BENCH = resolve(import.meta.dir, '../../pattern-library/bench');
const read = (file: string) => JSON.parse(readFileSync(resolve(BENCH, file), 'utf8'));

interface SearchQuery {
	id: string;
	query: string;
	relevant: string[];
	acceptable: string[];
}
interface LexiconRequest {
	id: string;
	lang?: string;
	stratum: string;
	request: string;
	expected_outcome: string;
	expected_ids: string[];
}
interface CompositionScenario {
	id: string;
	capabilities: string[];
	roots?: string[][];
}

const searchSet = (file: string): IntentCase[] =>
	(read(file).queries as SearchQuery[]).map((entry) => ({
		id: entry.id,
		stratum: entry.relevant.length > 0 ? 'intent' : 'negative',
		request: entry.query,
		outcome: entry.relevant.length > 0 ? 'resolved' : 'none',
		expected: [...entry.relevant, ...entry.acceptable],
	}));

const lexiconSet = (file: string): IntentCase[] =>
	(read(file).requests as LexiconRequest[]).map((entry) => ({
		id: entry.id,
		stratum: entry.lang ? `${entry.lang} ${entry.stratum}` : entry.stratum,
		request: entry.request,
		outcome:
			entry.expected_outcome === 'resolved' || entry.expected_outcome === 'ambiguous' ? entry.expected_outcome : 'none',
		expected: entry.expected_ids,
	}));

const compositionSet = (file: string): IntentCase[] =>
	(read(file).scenarios as CompositionScenario[]).flatMap((scenario) =>
		(scenario.roots ?? []).flatMap((roots, at): IntentCase[] => {
			const request = scenario.capabilities[at];
			if (request === undefined || roots.length === 0) return [];
			return [{ id: `${scenario.id}.${at}`, stratum: 'intent', request, outcome: 'resolved', expected: roots }];
		}),
	);

const SETS: Record<string, () => IntentCase[]> = {
	dev: () => searchSet('dev-queries.json'),
	holdout: () => searchSet('holdout-queries.json'),
	holdout2: () => searchSet('holdout2-queries.json'),
	lexicon: () => lexiconSet('lexicon-holdout.json'),
	fresh2: () => compositionSet('composition-fresh-2.json'),
	intent: () => lexiconSet('intent-holdout.json'),
	intent2: () => lexiconSet('intent-holdout2.json'),
	languageDev: () => lexiconSet('language-dev.json'),
	languages: () => lexiconSet('language-holdout.json'),
};

const argument = (name: string) => {
	const at = process.argv.indexOf(name);
	return at > 0 ? process.argv[at + 1] : undefined;
};

const { registry, error } = loadRegistry();
if (!registry) throw new Error(error ?? 'registry did not load');
const library = registry;

function answer(entry: IntentCase) {
	const started = performance.now();
	const ranked = rankCandidates(discover(library, entry.request)).map((candidate) => candidate.id);
	const selection = select(library, entry.request);
	const ms = performance.now() - started;
	const expected = new Set(entry.expected);
	const chosen = selection.status === 'selected' ? selection.chosen.id : null;
	return {
		id: entry.id,
		stratum: entry.stratum,
		outcome: entry.outcome,
		status: selection.status,
		chosen,
		first: ranked[0] ?? null,
		searchFirst: scorePatterns(entry.request, library.patterns)[0]?.pattern.id ?? null,
		rank: ranked.findIndex((id) => expected.has(id)) + 1 || null,
		wrongAdoption: chosen !== null && (entry.outcome !== 'resolved' || !expected.has(chosen)),
		expected: entry.expected,
		ms,
	};
}
type Row = ReturnType<typeof answer>;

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

const names = argument('--sets')?.split(',') ?? Object.keys(SETS);
const report: Record<string, { summary: Record<string, unknown>; rows: Omit<Row, 'ms'>[] }> = {};
const times: number[] = [];
for (const name of names) {
	const rows = SETS[name]().map(answer);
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
