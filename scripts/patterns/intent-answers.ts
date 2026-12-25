import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { discover, rankCandidates, select } from '../../pattern-library/planner.ts';
import type { Registry } from '../../pattern-library/schema.ts';
import { scorePatterns } from '../../pattern-library/search.ts';

interface IntentCase {
	id: string;
	stratum: string;
	request: string;
	outcome: 'resolved' | 'ambiguous' | 'none';
	expected: string[];
}

const BENCH = resolve(import.meta.dirname, '../../pattern-library/bench');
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

export const INTENT_SETS: Record<string, () => IntentCase[]> = {
	dev: () => searchSet('dev-queries.json'),
	holdout: () => searchSet('holdout-queries.json'),
	holdout2: () => searchSet('holdout2-queries.json'),
	lexicon: () => lexiconSet('lexicon-holdout.json'),
	fresh2: () => compositionSet('composition-fresh-2.json'),
	intent: () => lexiconSet('intent-holdout.json'),
	intent2: () => lexiconSet('intent-holdout2.json'),
	languageDev: () => lexiconSet('language-dev.json'),
	languages: () => lexiconSet('language-holdout.json'),
	ambiguityDev: () => lexiconSet('ambiguity-dev.json'),
	ambiguity: () => lexiconSet('ambiguity-holdout.json'),
	ambiguity2: () => lexiconSet('ambiguity-holdout2.json'),
};

export function answerIntent(library: Registry, entry: IntentCase) {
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
