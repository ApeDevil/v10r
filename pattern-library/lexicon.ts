/**
 * The Domain Lexicon (LE-1, program #95): which words point at which canonical concept, as which
 * kind of label, in which language. The registry defines concepts; the lexicon only says which
 * words point at them. Doctrine: `docs/blueprint/architecture/domain-lexicon/doctrine.md`.
 *
 * `lexicon.json` is the one authored vocabulary (it replaced `synonyms.json`). Everything else
 * here is derived from it or checked against the registry:
 * - **canonical-reference adapter** (`resolveTarget`): the only code that knows the registry's
 *   shape; a target is a record id, a declared capability phrase, an infrastructure need or a
 *   technology word, never a name invented here;
 * - **derived labels** (`derivedLabels`): identifiers, titles, capability phrases, need titles
 *   and technology words, computed from their authority and never copied into the lexicon;
 * - **integrity gates** (`lexiconProblems`): dangling targets, duplicates, conflicting kinds,
 *   normalization, scope, explicit ambiguity, bounds;
 * - **discovery projection** (`discoveryGroups`): the phrase groups pattern search widens a
 *   request with, until the resolver (LE-2) replaces it.
 *
 * Pure, deterministic and filesystem-free like `schema.ts` and `search.ts`: the stdio MCP bundle
 * reaches it by relative import. No resolver lives here yet (LE-2).
 */
import type { PatternRecord, RegCategory } from './schema.ts';
import { INFRASTRUCTURE_NEEDS, TECHNOLOGY_NEED } from './schema.ts';

/** The lexicon file's shape. Readers refuse any other value; a change reshapes every reader in the same commit. */
export const LEXICON_FORMAT = 1;

/** The site locales. A label carries one; a request is matched against every language (no detection). */
export const LEXICON_LANGUAGES = ['en', 'de', 'ru'] as const;
export type LexiconLanguage = (typeof LEXICON_LANGUAGES)[number];

/**
 * What a label says about its target (SKOS analogue in brackets):
 * - `identifier` (notation): the canonical id itself, exact only; authored only to restate a record's own id.
 * - `preferred` (prefLabel): the target's name; one per target per language.
 * - `equivalent` (altLabel): another name for the same concept; may stand in for the request's words.
 * - `hidden` (hiddenLabel): a compact form, acronym or misspelling; stands in, never displayed.
 * - `broader` / `narrower` / `related`: a different concept with a named relation; never stands in.
 * - `technology`: a product word that provides an infrastructure need; never stands in.
 */
export const LABEL_KINDS = [
	'identifier',
	'preferred',
	'equivalent',
	'hidden',
	'broader',
	'narrower',
	'related',
	'technology',
] as const;
export type LabelKind = (typeof LABEL_KINDS)[number];

/** Kinds whose label may stand in for the request's words: the only kinds that can be ambiguous. */
export const STAND_IN_KINDS: ReadonlySet<LabelKind> = new Set(['identifier', 'preferred', 'equivalent', 'hidden']);

/** What a target names in the registry. */
export const TARGET_KINDS = ['record', 'capability', 'need', 'technology'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

/** A canonical reference: `record` → a record id; `capability` → a phrase a record declares, verbatim; `need` → an infrastructure need id; `technology` → a `TECHNOLOGY_NEED` word. */
export interface LexiconTarget {
	kind: TargetKind;
	id: string;
}

/** Who wrote a label and when: `synonyms-4.1` migrated from Slice 4.1's `synonyms.json`; `le-1` added in LE-1. */
export const LEXICON_PROVENANCES = ['synonyms-4.1', 'le-1'] as const;
export type LexiconProvenance = (typeof LEXICON_PROVENANCES)[number];

/** `reviewed`: classification checked by a reviewed commit. `provisional`: kept, but the target or kinds are a best fit that a later piece should revisit. */
export const LEXICON_STATUSES = ['reviewed', 'provisional'] as const;
export type LexiconStatus = (typeof LEXICON_STATUSES)[number];

export interface LexiconLabel {
	text: string;
	lang: LexiconLanguage;
	kind: LabelKind;
	/** For `broader`/`narrower`/`related`: the canonical concept the label names, when one exists. Required for `technology` (its need). */
	refers?: LexiconTarget;
	/** Overrides the entry's provenance for a label added later. */
	provenance?: LexiconProvenance;
	/** Why a non-obvious classification was made. */
	note?: string;
}

export interface LexiconEntry {
	target: LexiconTarget;
	/** The registry category the labels are meant in (scope): `identity`, `velocity-data`, … */
	context: string;
	status: LexiconStatus;
	provenance: LexiconProvenance;
	labels: LexiconLabel[];
	note?: string;
}

/** A stand-in form that points at several targets on purpose. Undeclared, the same form on two targets fails. */
export interface LexiconAmbiguity {
	text: string;
	lang: LexiconLanguage;
	targets: LexiconTarget[];
	note: string;
}

export interface Lexicon {
	format: typeof LEXICON_FORMAT;
	note?: string;
	entries: LexiconEntry[];
	ambiguities: LexiconAmbiguity[];
	/** Former vocabulary deliberately not migrated, each with its reason, so every old phrase stays accounted for. */
	removed: { phrases: string[]; provenance: LexiconProvenance; reason: string }[];
}

/** Doctrine §7 bounds. */
export const LEXICON_BOUNDS = { maxLabels: 5000, maxLabelWords: 6, maxLabelChars: 80 } as const;

/**
 * The lexicon's matching form (doctrine §7): Unicode NFKC, locale-independent lower case, tokens of
 * letters and digits joined by one space. Combining marks fold (`ü` = `u`, `ё` = `е`) and `ß` = `ss`,
 * for matching only. Unlike the pattern tokenizer it keeps every word, stopwords included, and every
 * script: `sign up` stays `sign up`, `Übersetzung` stays a word.
 */
export function normalizeLabel(text: string): string {
	return (
		text
			.normalize('NFKC')
			.toLowerCase()
			.normalize('NFD')
			.replace(/\p{M}/gu, '')
			.replace(/ß/g, 'ss')
			.match(/[\p{L}\p{N}]+/gu) ?? []
	).join(' ');
}

const targetKey = (target: LexiconTarget) => `${target.kind}:${target.id}`;
const sameTargets = (a: readonly LexiconTarget[], b: readonly LexiconTarget[]) =>
	[...new Set(a.map(targetKey))].sort().join('|') === [...new Set(b.map(targetKey))].sort().join('|');

/** What the adapter needs from the registry. A project emulating the pattern replaces this, not the resolver. */
export interface LexiconRegistryView {
	patterns: readonly Pick<PatternRecord, 'id' | 'title' | 'category' | 'capabilities'>[];
	categories: readonly Pick<RegCategory, 'id'>[];
}

/**
 * Canonical-reference adapter: what a target names, or why it names nothing. A retired or renamed id
 * is simply not current, so it is refused like any other unknown id; ids are never aliased.
 */
export function resolveTarget(
	target: LexiconTarget,
	registry: LexiconRegistryView,
): { ok: true; categories: string[] } | { ok: false; reason: string } {
	switch (target.kind) {
		case 'record': {
			const record = registry.patterns.find((pattern) => pattern.id === target.id);
			if (record) return { ok: true, categories: [record.category] };
			const byTitle = registry.patterns.find((pattern) => pattern.title.toLowerCase() === target.id.toLowerCase());
			return {
				ok: false,
				reason: byTitle
					? `names a record by its title; use its id "${byTitle.id}"`
					: `no current record has id "${target.id}"`,
			};
		}
		case 'capability': {
			const declaring = registry.patterns.filter((pattern) => pattern.capabilities.includes(target.id));
			return declaring.length > 0
				? { ok: true, categories: declaring.map((pattern) => pattern.category) }
				: { ok: false, reason: `no record declares the capability "${target.id}" verbatim` };
		}
		case 'need':
			return INFRASTRUCTURE_NEEDS.some((need) => need.id === target.id)
				? { ok: true, categories: [] }
				: { ok: false, reason: `"${target.id}" is not an infrastructure need` };
		case 'technology':
			return TECHNOLOGY_NEED.has(target.id)
				? { ok: true, categories: [] }
				: { ok: false, reason: `"${target.id}" is not a technology of any infrastructure need` };
		default:
			return { ok: false, reason: `unknown target kind "${(target as LexiconTarget).kind}"` };
	}
}

/** A label computed from its authority (never authored): what the registry and `schema.ts` already say. */
export interface DerivedLabel {
	text: string;
	lang: 'en';
	kind: Extract<LabelKind, 'identifier' | 'preferred' | 'technology'>;
	target: LexiconTarget;
	from: 'id' | 'title' | 'capability' | 'need' | 'technology';
}

/**
 * Derived labels for the targets the lexicon names, plus every record's identifier (identifiers are
 * exact and never aliased, so all of them guard against aliasing). Keywords are not derived: they
 * stay the registry's contextual terms, read by search directly.
 */
export function derivedLabels(lexicon: Pick<Lexicon, 'entries'>, registry: LexiconRegistryView): DerivedLabel[] {
	const labels: DerivedLabel[] = [];
	for (const record of registry.patterns) {
		labels.push({
			text: record.id,
			lang: 'en',
			kind: 'identifier',
			target: { kind: 'record', id: record.id },
			from: 'id',
		});
		labels.push({
			text: record.title,
			lang: 'en',
			kind: 'preferred',
			target: { kind: 'record', id: record.id },
			from: 'title',
		});
	}
	const named = new Set(lexicon.entries.map((entry) => targetKey(entry.target)));
	for (const entry of lexicon.entries)
		for (const label of entry.labels) if (label.refers) named.add(targetKey(label.refers));
	for (const key of named) {
		const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
		if (kind === 'capability')
			labels.push({ text: id, lang: 'en', kind: 'preferred', target: { kind: 'capability', id }, from: 'capability' });
		if (kind === 'need') {
			const need = INFRASTRUCTURE_NEEDS.find((entry) => entry.id === id);
			if (need) {
				labels.push({ text: need.title, lang: 'en', kind: 'preferred', target: { kind: 'need', id }, from: 'need' });
				for (const technology of need.technologies)
					labels.push({
						text: technology,
						lang: 'en',
						kind: 'technology',
						target: { kind: 'need', id },
						from: 'technology',
					});
			}
		}
	}
	return labels;
}

/**
 * The discovery projection: per entry, its English labels from Slice 4.1, in authored order. Pattern
 * search (`synonymsOf`) widens a request with these exactly as it did with `synonyms.json`, so search
 * behaviour is unchanged until the resolver is integrated (LE-3). Labels added later, and labels in
 * other languages, are lexicon data only until then: the pattern tokenizer is ASCII-only (defect D1).
 */
export function discoveryGroups(lexicon: Pick<Lexicon, 'entries'>): string[][] {
	return lexicon.entries
		.map((entry) =>
			entry.labels
				.filter((label) => label.lang === 'en' && (label.provenance ?? entry.provenance) === 'synonyms-4.1')
				.map((label) => label.text),
		)
		.filter((group) => group.length >= 2);
}

/** What the gates read beyond the lexicon and the registry: the naming and translation authorities, and the search tokenizer. */
export interface LexiconGateContext {
	/** Retired terms from `docs/naming.md` ("Retired terms the gate enforces"). */
	retiredTerms: readonly string[];
	/** The term lock of `content/glossary.md`: en term → its locked de and ru translations. */
	termLock: readonly { en: string; de: string; ru: string }[];
	/** The pattern tokenizer, to find phrases that lose a word to its stopword list (defect D3). */
	searchTerms: (text: string) => string[];
}

/**
 * Every integrity problem of a lexicon against a registry, as readable sentences. Empty means valid.
 * Gated by `lexicon.test.ts` and `bun run patterns:validate`.
 */
export function lexiconProblems(
	lexicon: Lexicon,
	registry: LexiconRegistryView,
	context: LexiconGateContext,
): string[] {
	const problems: string[] = [];
	const at = (entry: LexiconEntry, label?: LexiconLabel) =>
		`entry ${targetKey(entry.target)}${label ? ` label "${label.text}" (${label.lang}, ${label.kind})` : ''}`;
	if (lexicon.format !== LEXICON_FORMAT) problems.push(`format ${lexicon.format} is not ${LEXICON_FORMAT}`);
	const categories = new Set(registry.categories.map((category) => category.id));
	const retired = new Set(context.retiredTerms.map((term) => normalizeLabel(term)));
	const recordIds = new Map(registry.patterns.map((record) => [normalizeLabel(record.id), record.id]));
	const derived = derivedLabels(lexicon, registry);

	/** normalized form + lang → target key → kinds, across authored and derived labels. */
	const forms = new Map<string, Map<string, Set<LabelKind>>>();
	const note = (form: string, lang: string, target: LexiconTarget, kind: LabelKind) => {
		const key = `${lang} ${form}`;
		const byTarget = forms.get(key) ?? new Map<string, Set<LabelKind>>();
		const kinds = byTarget.get(targetKey(target)) ?? new Set<LabelKind>();
		kinds.add(kind);
		byTarget.set(targetKey(target), kinds);
		forms.set(key, byTarget);
	};
	for (const label of derived)
		if (label.kind !== 'identifier') note(normalizeLabel(label.text), 'en', label.target, label.kind);
	const derivedPreferred = new Map<string, Set<string>>();
	for (const label of derived.filter((entry) => entry.kind === 'preferred')) {
		const key = `${targetKey(label.target)} en`;
		derivedPreferred.set(key, (derivedPreferred.get(key) ?? new Set()).add(normalizeLabel(label.text)));
	}

	let labelCount = 0;
	const seen = new Set<string>();
	const preferred = new Map<string, Set<string>>();
	for (const entry of lexicon.entries) {
		const resolved = resolveTarget(entry.target, registry);
		if (!resolved.ok) problems.push(`${at(entry)}: dangling target, ${resolved.reason}`);
		if (!categories.has(entry.context))
			problems.push(`${at(entry)}: context "${entry.context}" is not a registry category`);
		if (!LEXICON_STATUSES.includes(entry.status)) problems.push(`${at(entry)}: unknown status "${entry.status}"`);
		if (!LEXICON_PROVENANCES.includes(entry.provenance))
			problems.push(`${at(entry)}: unknown provenance "${entry.provenance}"`);
		if (entry.labels.length === 0) problems.push(`${at(entry)}: has no labels`);
		for (const label of entry.labels) {
			labelCount++;
			const form = normalizeLabel(label.text);
			if (!LABEL_KINDS.includes(label.kind)) problems.push(`${at(entry, label)}: unknown kind`);
			if (!LEXICON_LANGUAGES.includes(label.lang)) problems.push(`${at(entry, label)}: unknown language`);
			if (label.provenance !== undefined && !LEXICON_PROVENANCES.includes(label.provenance))
				problems.push(`${at(entry, label)}: unknown provenance "${label.provenance}"`);
			// Normalization: authored text is already NFKC, trimmed, single-spaced, and has a matching form.
			if (label.text !== label.text.normalize('NFKC') || label.text !== label.text.trim().replace(/\s+/g, ' '))
				problems.push(`${at(entry, label)}: text is not NFKC with single spaces`);
			if (form === '') problems.push(`${at(entry, label)}: has no letters or digits`);
			if (label.text.length > LEXICON_BOUNDS.maxLabelChars || form.split(' ').length > LEXICON_BOUNDS.maxLabelWords)
				problems.push(
					`${at(entry, label)}: longer than ${LEXICON_BOUNDS.maxLabelWords} words or ${LEXICON_BOUNDS.maxLabelChars} characters`,
				);
			const duplicate = `${targetKey(entry.target)} ${label.lang} ${form} ${label.kind}`;
			if (seen.has(duplicate)) problems.push(`${at(entry, label)}: duplicate label`);
			seen.add(duplicate);
			if (retired.has(form)) problems.push(`${at(entry, label)}: is a retired term in docs/naming.md`);

			// Identifiers are exact and never aliased.
			if (label.kind === 'identifier') {
				if (entry.target.kind !== 'record' || label.text !== entry.target.id)
					problems.push(`${at(entry, label)}: an identifier label may only restate its own record's id`);
			} else {
				const owner = recordIds.get(form);
				if (owner && !(entry.target.kind === 'record' && entry.target.id === owner))
					problems.push(`${at(entry, label)}: equals the id of record "${owner}"; ids are never aliased`);
				note(form, label.lang, entry.target, label.kind);
			}
			if (label.kind === 'preferred') {
				const key = `${targetKey(entry.target)} ${label.lang}`;
				preferred.set(key, (preferred.get(key) ?? new Set()).add(form));
			}

			// Relations and technologies.
			if (label.refers) {
				if (!['broader', 'narrower', 'related', 'technology'].includes(label.kind))
					problems.push(`${at(entry, label)}: only a relation or technology label refers to another concept`);
				const refers = resolveTarget(label.refers, registry);
				if (!refers.ok) problems.push(`${at(entry, label)}: dangling reference, ${refers.reason}`);
			}
			const technologyNeed = TECHNOLOGY_NEED.get(form);
			if (label.kind === 'technology') {
				if (label.refers?.kind !== 'need') problems.push(`${at(entry, label)}: a technology label refers to its need`);
				else if (technologyNeed && technologyNeed !== label.refers.id)
					problems.push(
						`${at(entry, label)}: schema.ts maps "${form}" to need "${technologyNeed}", not "${label.refers.id}"`,
					);
			} else if (technologyNeed && label.lang === 'en')
				problems.push(
					`${at(entry, label)}: "${form}" is a technology of need "${technologyNeed}"; label it technology`,
				);
		}

		// D3: a stand-in phrase that loses a word to the search stopwords cannot stand in for the request
		// ("sign up" → "sign"); it needs a partner in the same entry and language that can.
		for (const label of entry.labels.filter((entry) => STAND_IN_KINDS.has(entry.kind) && entry.lang === 'en')) {
			const lossy = (text: string) => context.searchTerms(text).length < normalizeLabel(text).split(' ').length;
			if (!lossy(label.text)) continue;
			const partner = entry.labels.some(
				(other) => other !== label && other.lang === 'en' && STAND_IN_KINDS.has(other.kind) && !lossy(other.text),
			);
			if (!partner)
				problems.push(
					`${at(entry, label)}: loses a word to the search stopwords and has no stand-in partner that does not`,
				);
		}
	}
	if (labelCount > LEXICON_BOUNDS.maxLabels)
		problems.push(`${labelCount} labels exceed the bound of ${LEXICON_BOUNDS.maxLabels}`);

	// One preferred label per target per language, counting the derived one.
	for (const [key, texts] of preferred) {
		const all = new Set([...texts, ...(derivedPreferred.get(key) ?? [])]);
		if (all.size > 1) problems.push(`${key}: more than one preferred label (${[...all].join(', ')})`);
	}

	// Kinds disjoint per target, and explicit ambiguity across targets.
	const ambiguities = new Map(
		lexicon.ambiguities.map((entry) => [`${entry.lang} ${normalizeLabel(entry.text)}`, entry]),
	);
	const used = new Set<string>();
	for (const [key, byTarget] of forms) {
		for (const [target, kinds] of byTarget)
			if (kinds.size > 1) problems.push(`${target}: "${key}" carries conflicting kinds (${[...kinds].join(', ')})`);
		const standIn = [...byTarget].filter(([, kinds]) => [...kinds].some((kind) => STAND_IN_KINDS.has(kind)));
		if (standIn.length < 2) continue;
		const declared = ambiguities.get(key);
		const targets = standIn.map(([target]) => ({
			kind: target.split(':')[0] as TargetKind,
			id: target.slice(target.indexOf(':') + 1),
		}));
		if (!declared)
			problems.push(`"${key}" stands in for ${standIn.map(([target]) => target).join(', ')}; declare the ambiguity`);
		else if (!sameTargets(declared.targets, targets))
			problems.push(
				`ambiguity "${key}" declares other targets than the labels name (${standIn.map(([target]) => target).join(', ')})`,
			);
		used.add(key);
	}
	for (const [key, entry] of ambiguities) {
		if (!used.has(key)) problems.push(`ambiguity "${key}" is stale: no two targets carry it as a stand-in label`);
		for (const target of entry.targets) {
			const resolved = resolveTarget(target, registry);
			if (!resolved.ok) problems.push(`ambiguity "${key}": dangling target, ${resolved.reason}`);
		}
	}

	// Translation term lock (content/glossary.md): an entry that names a locked term in English and
	// labels itself in de or ru carries the locked translation among those labels.
	for (const entry of lexicon.entries) {
		const english = new Set(
			entry.labels.filter((label) => label.lang === 'en').map((label) => normalizeLabel(label.text)),
		);
		for (const term of context.termLock) {
			if (!english.has(normalizeLabel(term.en))) continue;
			for (const lang of ['de', 'ru'] as const) {
				const labels = entry.labels.filter((label) => label.lang === lang).map((label) => normalizeLabel(label.text));
				if (labels.length > 0 && !labels.includes(normalizeLabel(term[lang])))
					problems.push(
						`${at(entry)}: names "${term.en}" but its ${lang} labels lack the locked translation "${term[lang]}"`,
					);
			}
		}
	}
	return problems;
}
