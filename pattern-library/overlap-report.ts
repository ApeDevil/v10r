/**
 * Advisory overlap report (POE Slice 7, D-27): deterministic, explainable REVIEW CANDIDATES where two
 * records may describe one concept, one record may carry several, or a record's place in the graph
 * looks unintended. It decides nothing: no record is merged, renamed or failed because of it, there
 * is no one-capability-one-owner rule, and isolation is allowed. Every candidate names its rule, the
 * records, the measured facts and the threshold, so a reviewer can disagree with it precisely.
 *
 * Text comparison uses the registry's one tokenizer (`patternTerms`, `search.ts`); relationships come
 * from the graph (`graphOf`), never a second walker. Lexical only: no embeddings (Slice 7 defers
 * semantic search), no network, no randomness. Same registry, same report.
 */
import { graphOf } from './pattern-graph.ts';
import type { PatternRecord, Registry } from './schema.ts';
import { patternTerms } from './search.ts';

export const OVERLAP_RULES = {
	'capability-collision': 'the same capability phrase is declared by more than one record',
	'near-duplicate': 'two records whose title and summary share most of their terms',
	'shared-code': 'two records that cite the same code path as their implementation',
	'generic-capability': 'a capability phrase too generic to tell its owner apart (one term, or a generic word only)',
	'combined-responsibilities': 'a record whose capabilities fall apart into unrelated groups',
	'over-specialized': 'a specialization that adds nothing of its own (no own invariant, capability or code path)',
	'unexplained-isolation': 'a record with no relationship at all that shares code or capabilities with others',
	'repeated-constituents': 'two wholes composing the same set of three or more constituents',
	'inconsistent-applicability': 'two records whose when-to-use texts nearly match but sit in different categories',
} as const;
export type OverlapRule = keyof typeof OVERLAP_RULES;

/** The thresholds, stated with the report so every candidate is reproducible. */
export const OVERLAP_THRESHOLDS = {
	nearDuplicate: 0.5,
	applicability: 0.6,
	combinedGroups: 4,
	repeatedConstituents: 3,
} as const;

/** Capability words that say what kind of thing, not which one (a single one is never an owner). */
const GENERIC = new Set([
	'api',
	'ui',
	'data',
	'state',
	'config',
	'configuration',
	'tool',
	'tools',
	'system',
	'support',
	'management',
	'handling',
	'integration',
	'service',
	'utility',
]);

export interface OverlapCandidate {
	rule: OverlapRule;
	records: string[];
	/** The measured facts, in words. */
	facts: string;
}

const jaccard = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => {
	if (a.size === 0 || b.size === 0) return 0;
	let shared = 0;
	for (const term of a) if (b.has(term)) shared += 1;
	return shared / (a.size + b.size - shared);
};
const termsOf = (text: string) => new Set(patternTerms(text));
const capabilityKey = (capability: string) => patternTerms(capability).join(' ');
const codePaths = (record: PatternRecord) => record.code.map((ref) => ref.path);
const round = (value: number) => Math.round(value * 100) / 100;

export function overlapCandidates(registry: Registry): OverlapCandidate[] {
	const graph = graphOf(registry);
	const records = registry.patterns;
	const out: OverlapCandidate[] = [];

	// Capability collisions and generic capabilities.
	const byCapability = new Map<string, { phrase: string; ids: string[] }>();
	for (const record of records) {
		for (const capability of record.capabilities ?? []) {
			const key = capabilityKey(capability);
			if (!key) continue;
			const entry = byCapability.get(key) ?? { phrase: capability, ids: [] };
			if (!entry.ids.includes(record.id)) entry.ids.push(record.id);
			byCapability.set(key, entry);
			const terms = key.split(' ');
			if (terms.length === 1 && GENERIC.has(terms[0]))
				out.push({ rule: 'generic-capability', records: [record.id], facts: `"${capability}" is one generic term` });
		}
	}
	for (const [, { phrase, ids }] of [...byCapability].sort(([a], [b]) => a.localeCompare(b)))
		if (ids.length > 1) out.push({ rule: 'capability-collision', records: [...ids].sort(), facts: `"${phrase}"` });

	// Pairwise text and code comparisons (n² over ~170 records: fine for an offline report).
	const text = new Map(records.map((record) => [record.id, termsOf(`${record.title} ${record.summary}`)]));
	const applicability = new Map(records.map((record) => [record.id, termsOf(record.when_to_use ?? '')]));
	for (let i = 0; i < records.length; i += 1) {
		for (let j = i + 1; j < records.length; j += 1) {
			const a = records[i];
			const b = records[j];
			const pair = [a.id, b.id].sort();
			const similarity = jaccard(text.get(a.id) as Set<string>, text.get(b.id) as Set<string>);
			if (similarity >= OVERLAP_THRESHOLDS.nearDuplicate)
				out.push({ rule: 'near-duplicate', records: pair, facts: `title+summary term overlap ${round(similarity)}` });
			const shared = codePaths(a).filter((path) => codePaths(b).includes(path));
			if (shared.length > 0)
				out.push({ rule: 'shared-code', records: pair, facts: `both cite ${shared.sort().join(', ')}` });
			const when = jaccard(applicability.get(a.id) as Set<string>, applicability.get(b.id) as Set<string>);
			if (when >= OVERLAP_THRESHOLDS.applicability && a.category !== b.category)
				out.push({
					rule: 'inconsistent-applicability',
					records: pair,
					facts: `when-to-use overlap ${round(when)}; categories ${a.category} / ${b.category}`,
				});
		}
	}

	for (const record of records) {
		// Combined responsibilities: capabilities that share no term with each other, grouped.
		const caps = (record.capabilities ?? []).map((capability) => new Set(patternTerms(capability)));
		const groups: Set<string>[] = [];
		for (const cap of caps) {
			const home = groups.find((group) => [...cap].some((term) => group.has(term)));
			if (home) for (const term of cap) home.add(term);
			else groups.push(new Set(cap));
		}
		if (groups.length >= OVERLAP_THRESHOLDS.combinedGroups && caps.length >= OVERLAP_THRESHOLDS.combinedGroups + 2)
			out.push({
				rule: 'combined-responsibilities',
				records: [record.id],
				facts: `${caps.length} capabilities in ${groups.length} groups that share no term`,
			});

		// Over-specialized: a specialization with nothing of its own.
		const generalization = graph.generalizations(record.id)[0];
		if (generalization) {
			const parent = records.find((other) => other.id === generalization);
			const ownCode = codePaths(record).filter((path) => !(parent ? codePaths(parent) : []).includes(path));
			const ownCaps = (record.capabilities ?? []).filter(
				(capability) =>
					!(parent?.capabilities ?? []).some((other) => capabilityKey(other) === capabilityKey(capability)),
			);
			if (record.invariants.length === 0 && ownCode.length === 0 && ownCaps.length === 0)
				out.push({
					rule: 'over-specialized',
					records: [record.id, generalization],
					facts: 'no own invariant, capability or code path beyond its generalization',
				});
		}

		// Unexplained isolation: no edge either way, yet shares code or a capability with others.
		const edges = graph.edgesFrom(record.id).length + graph.edgesTo(record.id).length;
		if (edges === 0) {
			const sharesCode = records.some(
				(other) => other.id !== record.id && codePaths(other).some((path) => codePaths(record).includes(path)),
			);
			const sharesCapability = (record.capabilities ?? []).some(
				(capability) => (byCapability.get(capabilityKey(capability))?.ids.length ?? 0) > 1,
			);
			if (sharesCode || sharesCapability)
				out.push({
					rule: 'unexplained-isolation',
					records: [record.id],
					facts: `no relationship in or out, but shares ${[sharesCode ? 'code' : '', sharesCapability ? 'a capability' : ''].filter(Boolean).join(' and ')} with another record`,
				});
		}
	}

	// Repeated constituents: two wholes composing the same ≥ 3 constituents (authored edges).
	const parts = new Map(
		records.map((record) => [record.id, new Set(graph.edgesFrom(record.id, 'composes').map((edge) => edge.to))]),
	);
	for (let i = 0; i < records.length; i += 1) {
		for (let j = i + 1; j < records.length; j += 1) {
			const a = parts.get(records[i].id) as Set<string>;
			const b = parts.get(records[j].id) as Set<string>;
			const shared = [...a].filter((id) => b.has(id)).sort();
			if (shared.length >= OVERLAP_THRESHOLDS.repeatedConstituents)
				out.push({
					rule: 'repeated-constituents',
					records: [records[i].id, records[j].id].sort(),
					facts: `both compose ${shared.join(', ')}`,
				});
		}
	}

	const ruleOrder = Object.keys(OVERLAP_RULES);
	return out.sort(
		(x, y) =>
			ruleOrder.indexOf(x.rule) - ruleOrder.indexOf(y.rule) ||
			x.records.join().localeCompare(y.records.join()) ||
			x.facts.localeCompare(y.facts),
	);
}

/** The most similar pair by title+summary, so an empty near-duplicate section is read against it. */
export function closestPair(registry: Registry): { records: [string, string]; similarity: number } | null {
	const text = registry.patterns.map((record) => [record.id, termsOf(`${record.title} ${record.summary}`)] as const);
	let best: { records: [string, string]; similarity: number } | null = null;
	for (let i = 0; i < text.length; i += 1)
		for (let j = i + 1; j < text.length; j += 1) {
			const similarity = round(jaccard(text[i][1], text[j][1]));
			if (!best || similarity > best.similarity) best = { records: [text[i][0], text[j][0]], similarity };
		}
	return best;
}

/** The report as markdown: rules, thresholds, then candidates per rule. Advisory, always. */
export function overlapReport(registry: Registry): string {
	const candidates = overlapCandidates(registry);
	const closest = closestPair(registry);
	const lines = [
		'# Pattern overlap report (advisory)',
		'',
		'GENERATED by `bun run patterns:overlap`. Review candidates only: nothing here merges, renames or fails a record. There is no one-capability-one-owner rule, and an isolated record is allowed.',
		'',
		`Thresholds: ${Object.entries(OVERLAP_THRESHOLDS)
			.map(([key, value]) => `${key} ${value}`)
			.join(' · ')}. Lexical (the registry tokenizer), deterministic.`,
		'',
		closest
			? `Closest title+summary pair: \`${closest.records[0]}\` · \`${closest.records[1]}\` at ${closest.similarity} (near-duplicate needs ${OVERLAP_THRESHOLDS.nearDuplicate}).`
			: 'Fewer than two records.',
		'',
	];
	for (const [rule, meaning] of Object.entries(OVERLAP_RULES)) {
		const found = candidates.filter((candidate) => candidate.rule === rule);
		lines.push(`## ${rule} (${found.length})`, '', `_${meaning}._`, '');
		for (const candidate of found)
			lines.push(`- ${candidate.records.map((id) => `\`${id}\``).join(' · ')}: ${candidate.facts}`);
		if (found.length === 0) lines.push('- none');
		lines.push('');
	}
	return `${lines.join('\n').trimEnd()}\n`;
}
