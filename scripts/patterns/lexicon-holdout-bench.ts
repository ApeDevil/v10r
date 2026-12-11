/**
 * Scores pattern discovery and selection on the Domain Lexicon's blind holdout
 * (`pattern-library/bench/lexicon-holdout.json`), per stratum. Design and gates:
 * `docs/blueprint/architecture/domain-lexicon/evaluation.md` §2.
 *
 *   bun run patterns:lexicon-holdout
 *   bun run patterns:lexicon-holdout --write pattern-library/bench/lexicon-holdout-results.json
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import holdout from '../../pattern-library/bench/lexicon-holdout.json';
import lexiconJson from '../../pattern-library/lexicon.json';
import type { Lexicon } from '../../pattern-library/lexicon.ts';
import { compileLexicon, resolveTerms } from '../../pattern-library/lexicon-resolver.ts';
import { loadRegistry } from '../../pattern-library/load.ts';
import { discover, rankCandidates, select } from '../../pattern-library/planner.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';

interface HoldoutRequest {
	id: string;
	stratum: string;
	request: string;
	expected_outcome: 'resolved' | 'ambiguous' | 'unknown';
	expected_ids: string[];
}

const { registry, error } = loadRegistry();
if (!registry) throw new Error(error ?? 'registry did not load');
const requests = holdout.requests as HoldoutRequest[];
const index = compileLexicon(lexiconJson as Lexicon, registry);
const RESOLVER_OUTCOME = { resolved: 'resolved', ambiguous: 'ambiguous', unknown: 'unmatched' } as const;

const rows = requests.map((entry) => {
	const started = performance.now();
	const ranked = rankCandidates(discover(registry, entry.request)).map((candidate) => candidate.id);
	const selection = select(registry, entry.request);
	const ms = performance.now() - started;
	const expected = new Set(entry.expected_ids);
	const within = (k: number) =>
		expected.size === 0 ? null : ranked.slice(0, k).filter((id) => expected.has(id)).length / expected.size;
	const chosen = selection.status === 'selected' ? selection.chosen.id : null;
	return {
		id: entry.id,
		stratum: entry.stratum,
		expected: entry.expected_outcome,
		top: ranked[0] ?? null,
		firstCorrectRank: ranked.findIndex((id) => expected.has(id)) + 1 || null,
		acc1: expected.size === 0 ? null : expected.has(ranked[0] ?? ''),
		recall3: within(3),
		recall5: within(5),
		selection: selection.status,
		chosen,
		wrongSelection: chosen !== null && (entry.expected_outcome !== 'resolved' || !expected.has(chosen)),
		resolver: resolveTerms(entry.request, index).status,
		ms,
	};
});

const pct = (part: number, whole: number) => (whole === 0 ? null : Number(((100 * part) / whole).toFixed(1)));
const mean = (values: number[]) =>
	values.length === 0
		? null
		: Number(((100 * values.reduce((sum, value) => sum + value, 0)) / values.length).toFixed(1));
function summarize(subset: typeof rows) {
	const answerable = subset.filter((row) => row.acc1 !== null);
	return {
		requests: subset.length,
		accuracyAt1: pct(answerable.filter((row) => row.acc1).length, answerable.length),
		recallAt3: mean(answerable.map((row) => row.recall3 ?? 0)),
		recallAt5: mean(answerable.map((row) => row.recall5 ?? 0)),
		noCandidates: subset.filter((row) => row.top === null).length,
		selected: subset.filter((row) => row.selection === 'selected').length,
		wrongSelections: subset.filter((row) => row.wrongSelection).length,
		heldAmbiguous: subset.filter((row) => row.expected === 'ambiguous' && row.selection !== 'selected').length,
		abstainedUnknown: subset.filter((row) => row.expected === 'unknown' && row.selection !== 'selected').length,
		unmatchedUnknown: subset.filter((row) => row.expected === 'unknown' && row.selection === 'unmatched').length,
		resolverOutcomeAccuracy: pct(
			subset.filter((row) => row.resolver === RESOLVER_OUTCOME[row.expected as keyof typeof RESOLVER_OUTCOME]).length,
			subset.length,
		),
	};
}

const strata = [...new Set(rows.map((row) => row.stratum))];
const times = rows.map((row) => row.ms).sort((a, b) => a - b);
const report = {
	registryDigest: registryDigest(registry),
	patterns: registry.patterns.length,
	all: summarize(rows),
	strata: Object.fromEntries(
		strata.map((stratum) => [stratum, summarize(rows.filter((row) => row.stratum === stratum))]),
	),
	latencyMs: {
		median: Number(times[Math.floor(times.length / 2)].toFixed(2)),
		max: Number(times[times.length - 1].toFixed(2)),
	},
	rows: rows.map(({ ms: _ms, ...row }) => row),
};

const target = process.argv.indexOf('--write');
if (target > 0) writeFileSync(resolve(process.argv[target + 1]), `${JSON.stringify(report, null, '\t')}\n`);
console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
