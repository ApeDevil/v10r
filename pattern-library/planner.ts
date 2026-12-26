/**
 * The emulation planner in three stages with one contract each:
 *
 * 1. **Discovery** (`discover`) — natural language in, candidates out. It reads names, ids,
 *    provided capabilities, keywords and the rest of a record's text through the one scorer
 *    (`search.ts`, widened by the Domain Lexicon's resolver) and says WHICH kind of evidence
 *    matched: a name (id or title), a capability the record declares it provides, a keyword (a
 *    contextual term, not a promise), other text, or — when a semantic lane ran — meaning.
 * 2. **Selection** (`select`) — one candidate per request, an explicit ambiguity, or not enough
 *    evidence. Only a name or a declared capability (or a keyword said in full) may authorize
 *    automatic adoption; a description or semantic match yields candidates and a recovery call,
 *    never a step. Every tier and kind is eligible; no runner-up is adopted because
 *    its score is close. Canonical ids skip discovery: validated, never resolved through aliases.
 * 3. **Assembly** (`assemble`) — canonical ids in, a plan out, deterministically, through the
 *    shared graph (`pattern-graph.ts`) and nothing else: prerequisites, constituents at every
 *    level, specializations, principles, assumptions, needs, pins, order, conflicts, provenance.
 *    Assembly never reads the natural-language request.
 *
 * Framework-free and filesystem-free, like every module the offline MCP bundle carries.
 */
import type { EverydaySet } from './everyday-requests.ts';
import { targetProvides } from './infrastructure-needs.ts';
import {
	type Adoption,
	type AppliedAssumption,
	type Condition,
	type ConditionDecisions,
	graphOf,
	type ResolvedNeed,
	resolveNeeds,
	type StepReason,
} from './pattern-graph.ts';
import type { EntityKind, PatternRecord, PatternTier, Registry } from './schema.ts';
import {
	everydayReadingOf,
	isNamedExactly,
	type LexicalExpansion,
	lexicalExpansion,
	meetsAPhrase,
	patternTerms,
	type Scored,
	scorePatterns,
	standsIn,
} from './search.ts';

/**
 * What matched, strongest first: a name is a lookup; a capability a promise the record makes;
 * `everyday` a curated phrase of `everyday-requests.json`;
 * `overlap` most of the request in the record's own name and capabilities, though no whole phrase
 * ("crash-safe multi-step work" in "Durable step execution" / "crash recovery"); a keyword a
 * contextual term; text a description that mentions the words; `semantic` a meaning
 * match from an embedding lane — discovery evidence only, never ownership.
 */
export const EVIDENCE = ['name', 'capability', 'everyday', 'overlap', 'keyword', 'text', 'semantic'] as const;
export type Evidence = (typeof EVIDENCE)[number];

export interface Candidate {
	id: string;
	title: string;
	kind: EntityKind;
	tier: PatternTier;
	score: number;
	strength: Scored['strength'];
	declaredStrength: Scored['strength'];
	declaredScore: number;
	evidence: Evidence;
	/** The declared capability, keyword, or field names that matched. */
	matched: string[];
	/** The request says all of the matched phrase (otherwise the request is inside it). */
	complete: boolean;
	/** The request IS its id or title: a lookup, chosen over any other candidate. */
	exact: boolean;
	/** Request words that matched only through the Domain Lexicon, as "said → matched". */
	synonyms: string[];
	/** Cosine similarity from a semantic lane, when one ran (0-1). */
	similarity?: number;
	/** Two words of the request stand in one phrase of the record: without it, overlap is scattered words. */
	meetsPhrase: boolean;
	/** For keyword evidence: the share of the request's terms the matched keyword makes up. */
	keywordShare: number;
	/** Its place among the records an everyday phrase of the request names, when one does. */
	place: number | null;
}

/**
 * How a phrase of the record meets the request: `complete` when the request says all of it
 * ("stampede protection" in "cache stampede protection"), `partial` when the whole request is
 * inside it ("jobs" in "background jobs"), otherwise not at all. `expanded` are the request's
 * synonym alternatives: they may complete a phrase, never make one partial.
 */
function phraseFit(
	phrase: string,
	terms: ReadonlySet<string>,
	expanded: readonly (readonly string[])[],
): { fit: 'complete' | 'partial'; viaSynonym: boolean } | null {
	const own = patternTerms(phrase);
	if (own.length === 0 || (terms.size === 0 && expanded.length === 0)) return null;
	if (own.every((term) => terms.has(term))) return { fit: 'complete', viaSynonym: false };
	// Only whole alternative phrases inside the record's phrase count: "rag" may complete "rag",
	// one word of "retrieval-augmented generation" never completes "retrieval".
	const covered = new Set(expanded.filter((words) => words.every((word) => own.includes(word))).flat());
	if (covered.size > 0 && own.every((term) => terms.has(term) || covered.has(term)))
		return { fit: 'complete', viaSynonym: true };
	return terms.size > 0 && [...terms].every((term) => own.includes(term))
		? { fit: 'partial', viaSynonym: false }
		: null;
}

/**
 * The strongest evidence, in this order: a complete name, a complete declared capability, an everyday phrase, a
 * partial name, a partial capability, a keyword (complete, then partial), other text. A keyword
 * is a contextual term, never a promise, so it never outranks a capability or a name.
 */
const EVIDENCE_ORDER = [
	['name', true],
	['capability', true],
	['everyday', true],
	['name', false],
	['capability', false],
	['overlap', false],
	['keyword', true],
	['keyword', false],
	['text', false],
	['semantic', false],
] as const;

function evidenceOf(
	request: string,
	hit: Scored,
	lexical: LexicalExpansion,
): { evidence: Evidence; complete: boolean; matched: string[]; viaSynonym: boolean } {
	const pattern = hit.pattern;
	const terms = new Set(patternTerms(lexical.literal));
	// Only a stand-in label may complete a name or capability: a related term is context, never ownership.
	const expanded = [...[...lexical.byTerm.values()].flat(), ...lexical.concepts]
		.flatMap((use) => use.means)
		.filter(standsIn)
		.map((alternative) => alternative.words);
	const asId = request.trim().toLowerCase().replace(/\s+/g, '-');
	const bareId = pattern.id.startsWith(`${pattern.category}-`)
		? pattern.id.slice(pattern.category.length + 1)
		: pattern.id;
	const fits = (phrases: readonly string[]) => {
		const fitted = phrases.map((phrase) => ({ phrase, fit: phraseFit(phrase, terms, expanded) }));
		const complete = fitted.filter((entry) => entry.fit?.fit === 'complete');
		const partial = fitted.filter((entry) => entry.fit?.fit === 'partial');
		// A literal fit outranks one completed through a synonym.
		complete.sort((a, b) => Number(a.fit?.viaSynonym) - Number(b.fit?.viaSynonym));
		return {
			complete: complete.map((entry) => entry.phrase),
			partial: partial.map((entry) => entry.phrase),
			viaSynonym: complete.length > 0 && complete.every((entry) => entry.fit?.viaSynonym),
		};
	};
	const name = fits([pattern.title, bareId.replace(/-/g, ' ')]);
	const capability = fits(pattern.capabilities);
	const keyword = fits(pattern.keywords);
	if (pattern.id === asId) {
		name.complete.unshift(pattern.title);
		name.viaSynonym = false;
	}
	const found: Record<Evidence, { complete: string[]; partial: string[]; viaSynonym: boolean }> = {
		everyday: { complete: hit.everyday ? [hit.everyday.phrase] : [], partial: [], viaSynonym: false },
		name: { complete: name.complete.slice(0, 1), partial: name.partial.slice(0, 1), viaSynonym: name.viaSynonym },
		capability,
		keyword,
		overlap: {
			complete: [],
			// Most of the request (IDF-weighted) is in the record's own naming fields and keywords —
			// not only in its description — and some of it in its own name or capabilities.
			partial: hit.structuredCoverage >= OWN_OVERLAP && hit.ownCoverage >= OWN_NAME_SHARE ? hit.matchedFields : [],
			viaSynonym: false,
		},
		text: { complete: [], partial: hit.matchedFields, viaSynonym: false },
		semantic: { complete: [], partial: [], viaSynonym: false },
	};
	for (const [evidence, complete] of EVIDENCE_ORDER) {
		const matched = complete ? found[evidence].complete : found[evidence].partial;
		if (matched.length > 0) return { evidence, complete, matched, viaSynonym: complete && found[evidence].viaSynonym };
	}
	return { evidence: 'text', complete: false, matched: [], viaSynonym: false };
}

/**
 * `overlap` evidence: this share of a request (IDF-weighted) must sit in a record's naming fields
 * and keywords, and at least `OWN_NAME_SHARE` in its id, title or declared capabilities.
 */
export const OWN_OVERLAP = 0.6;
export const OWN_NAME_SHARE = 0.25;

/** A semantic lane's ranking for one request: canonical ids with their similarity (see `semantic-index.ts`). */
export type SemanticHits = readonly { id: string; similarity: number }[];

/**
 * Every lexical candidate for one request, graded by its evidence (the whole scored population:
 * evidence is classified before anything is cut, so a stronger candidate ranked sixth is not lost),
 * plus the semantic lane's candidates when one ran. Weak overlaps are kept, graded, never selected.
 */
export function discover(
	registry: Registry,
	request: string,
	limit = Number.POSITIVE_INFINITY,
	semantic?: SemanticHits,
): Candidate[] {
	const byId = new Map(registry.patterns.map((pattern) => [pattern.id, pattern]));
	const expansion = lexicalExpansion(request, registry.patterns);
	const requestTerms = new Set(patternTerms(expansion.literal));
	const requestSize = requestTerms.size + expansion.concepts.length;
	const lexical = scorePatterns(request, registry.patterns).map((hit): Candidate => {
		const { viaSynonym, ...evidence } = evidenceOf(request, hit, expansion);
		return {
			exact: isNamedExactly(hit.pattern, request),
			place: hit.everyday?.place ?? null,
			id: hit.pattern.id,
			title: hit.pattern.title,
			kind: hit.pattern.kind,
			tier: hit.pattern.tier,
			score: hit.score,
			strength: hit.strength,
			declaredStrength: hit.declaredStrength,
			declaredScore: hit.declaredScore,
			synonyms:
				viaSynonym && hit.viaSynonym.length === 0
					? [`${request.trim()} → ${evidence.matched[0]}`]
					: viaSynonym || evidence.evidence === 'text'
						? hit.viaSynonym.map((use) => `${use.said} → ${use.phrase}`)
						: [],
			meetsPhrase: evidence.evidence !== 'overlap' || meetsAPhrase(requestTerms, hit.pattern),
			keywordShare:
				evidence.evidence === 'keyword' && requestSize > 0
					? Math.min(1, new Set(patternTerms(evidence.matched[0] ?? '')).size / requestSize)
					: 0,
			...evidence,
		};
	});
	const seen = new Set(lexical.map((candidate) => candidate.id));
	const similarity = new Map((semantic ?? []).map((hit) => [hit.id, hit.similarity]));
	for (const candidate of lexical) {
		const value = similarity.get(candidate.id);
		if (value !== undefined) candidate.similarity = value;
	}
	// Semantic-only candidates: current canonical ids only (a stale or unknown id is never shown).
	const meaningOnly = (semantic ?? [])
		.filter((hit) => !seen.has(hit.id) && byId.has(hit.id))
		.map((hit): Candidate => {
			const pattern = byId.get(hit.id) as PatternRecord;
			return {
				exact: false,
				id: pattern.id,
				title: pattern.title,
				kind: pattern.kind,
				tier: pattern.tier,
				score: 0,
				strength: 'weak',
				declaredStrength: 'weak',
				declaredScore: 0,
				evidence: 'semantic',
				matched: [],
				complete: false,
				synonyms: [],
				meetsPhrase: false,
				keywordShare: 0,
				place: null,
				similarity: hit.similarity,
			};
		});
	return [...lexical, ...meaningOnly].slice(0, limit);
}

/**
 * A runner-up within this share of the best score, with evidence as strong, makes the request
 * ambiguous — unless one already adopts the other (asking for a part names the whole's need).
 */
export const AMBIGUITY_RATIO = 0.75;
/** How many candidates an unresolved request offers for recovery. */
export const RECOVERY_CANDIDATES = 5;
/**
 * An owner that answers only part of the request must rank within this share of the best candidate:
 * a short name that is one detail of a long request ("agent" in "approval-gated agent that writes …")
 * is not what the request asks for. Intent phrases count here, so they can withhold an adoption.
 */
export const OWNER_SCORE_SHARE = 0.8;
/**
 * A request of one or two terms names a topic. Every unrelated record that carries the topic is a
 * rival from this share of the leader's score; for a single term, at any score.
 */
export const TOPIC_RATIOS: Readonly<Record<number, number | undefined>> = { 1: 0, 2: 0.6 };
/**
 * A record that ranks this far above the leader leaves the request open, whatever its own evidence:
 * search would list it first, so picking the other one silently hides the choice.
 */
export const OUTRANKS_RATIO = 1.1;
const GRADES: readonly Scored['strength'][] = ['weak', 'partial', 'strong'];
const rankOf = (candidate: Pick<Candidate, 'evidence' | 'complete'>) =>
	EVIDENCE_ORDER.findIndex(
		([evidence, complete]) =>
			evidence === candidate.evidence &&
			(complete === candidate.complete || evidence === 'text' || evidence === 'semantic' || evidence === 'overlap'),
	);

/**
 * Evidence that may authorize automatic adoption: the record's own name or a
 * capability it declares (literally or through the lexicon), or a contextual keyword the
 * request says in full. A description match or a semantic match is a candidate, never an owner.
 * Scattered words (`meetsPhrase` false) still make a rival; `ownersOf` never lets them lead.
 */
function authorizes(candidate: Candidate): boolean {
	if (candidate.exact || candidate.place !== null) return true;
	if (candidate.declaredStrength === 'weak') return false;
	if (candidate.evidence === 'name' || candidate.evidence === 'capability') return true;
	if (candidate.evidence === 'overlap') return candidate.declaredStrength === 'strong';
	// A contextual keyword authorizes only when it is most of what the request says.
	return candidate.evidence === 'keyword' && candidate.complete && candidate.keywordShare >= 0.5;
}

const placeOf = (candidate: Candidate) => candidate.place ?? Number.MAX_SAFE_INTEGER;

/** Strongest evidence first, then score; semantic-only candidates last, by similarity. */
function byEvidence(a: Candidate, b: Candidate): number {
	return (
		Number(b.exact) - Number(a.exact) ||
		placeOf(a) - placeOf(b) ||
		rankOf(a) - rankOf(b) ||
		// The request's own words before the lexicon's, at the same evidence class.
		Number(a.synonyms.length > 0 && a.evidence !== 'text') - Number(b.synonyms.length > 0 && b.evidence !== 'text') ||
		b.declaredScore - a.declaredScore ||
		(b.similarity ?? 0) - (a.similarity ?? 0) ||
		(a.id < b.id ? -1 : 1)
	);
}

function ownersOf(all: readonly Candidate[]): Candidate[] {
	const top = Math.max(0, ...all.map((candidate) => candidate.score));
	const leads = (candidate: Candidate) =>
		candidate.exact ||
		candidate.place !== null ||
		(candidate.complete && candidate.declaredStrength === 'strong') ||
		candidate.score >= top * OWNER_SCORE_SHARE;
	return all.filter((candidate) => authorizes(candidate) && candidate.meetsPhrase && leads(candidate)).sort(byEvidence);
}

/**
 * The order candidates are offered in — the ranking discovery is measured on: records
 * whose evidence may authorize adoption first (strongest evidence, then score), then the rest by
 * lexical score interleaved with semantic candidates by similarity.
 */
export function rankCandidates(all: readonly Candidate[]): Candidate[] {
	const owners = ownersOf(all);
	const rest = all.filter((candidate) => !owners.includes(candidate));
	const lexical = rest.filter((candidate) => candidate.evidence !== 'semantic');
	const semantic = rest
		.filter((candidate) => candidate.similarity !== undefined)
		.sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
	const out: Candidate[] = [...owners];
	const seen = new Set(out.map((candidate) => candidate.id));
	for (let i = 0; i < lexical.length || i < semantic.length; i++) {
		for (const candidate of [lexical[i], semantic[i]]) {
			if (candidate && !seen.has(candidate.id)) {
				seen.add(candidate.id);
				out.push(candidate);
			}
		}
	}
	return out;
}

export type Selection =
	| { request: string; status: 'selected'; chosen: Candidate; reason: string }
	| { request: string; status: 'set'; set: EverydaySet; chosen: Candidate[]; reason: string }
	| { request: string; status: 'uncovered'; topic: string; nearest: readonly string[]; reason: string }
	/** Several records match with equally strong ownership evidence. */
	| { request: string; status: 'ambiguous'; candidates: Candidate[]; reason: string }
	/** Candidates exist, but none names the request or declares it: related, not established. */
	| { request: string; status: 'insufficient'; candidates: Candidate[]; reason: string }
	/** Nothing in the registry relates to the request. */
	| { request: string; status: 'unmatched'; candidates: []; reason: string };

export function select(registry: Registry, request: string, semantic?: SemanticHits): Selection {
	const all = discover(registry, request, Number.POSITIVE_INFINITY, semantic);
	if (all.length === 0 && everydayReadingOf(request, registry.patterns)?.kind !== 'uncovered') {
		return { request, status: 'unmatched', candidates: [], reason: 'nothing in the registry relates to it' };
	}
	const everyday = selectEveryday(registry, request, all);
	if (everyday) return everyday;
	const [best] = ownersOf(all);
	const rest = all.filter((candidate) => candidate !== best && authorizes(candidate)).sort(byEvidence);
	if (!best) {
		const candidates = rankCandidates(all).slice(0, RECOVERY_CANDIDATES);
		return {
			request,
			status: 'insufficient',
			candidates,
			reason:
				candidates.length > 0 &&
				candidates.every((candidate) => candidate.evidence === 'semantic' || candidate.evidence === 'text')
					? 'no record names it or declares it as a capability; these only describe or mean something similar'
					: 'no record names it or declares it as a capability with enough of the request matched; these are related',
		};
	}
	const graph = graphOf(registry);
	const adopts = (whole: string, part: string) => graph.adopt([whole]).steps.includes(part);
	const asked = new Set(patternTerms(request));
	const topicRatio = TOPIC_RATIOS[asked.size];
	const carriesTopic = (other: Candidate) =>
		topicRatio !== undefined &&
		other.declaredStrength === 'strong' &&
		other.declaredScore >= best.declaredScore * topicRatio &&
		(!best.complete || other.evidence === 'name' || other.evidence === 'capability');
	const keywordOf = (candidate: Candidate) => patternTerms(candidate.matched[0] ?? '').join(' ');
	const sharesKeyword = (other: Candidate) =>
		topicRatio !== undefined &&
		best.evidence === 'keyword' &&
		rankOf(other) === rankOf(best) &&
		keywordOf(other) === keywordOf(best);
	const isWholeRequest = best.complete && asked.size === 1;
	const isDeclared = best.complete && (best.evidence === 'name' || best.evidence === 'capability');
	const gradedAsHigh = (other: Candidate) =>
		asked.size === 1 || GRADES.indexOf(other.strength) >= GRADES.indexOf(best.strength);
	const sharesShortRequest = (other: Candidate) => {
		if (topicRatio === undefined || isWholeRequest) return false;
		if (isDeclared) return adopts(other.id, best.id) && other.score > best.score * AMBIGUITY_RATIO;
		return other.score > best.score * topicRatio;
	};
	const fitsAsWell = (other: Candidate) =>
		gradedAsHigh(other) && (other.score > best.score * OUTRANKS_RATIO || sharesShortRequest(other));
	const unrelated = (other: Candidate) => !adopts(best.id, other.id) && !adopts(other.id, best.id);
	const owningRivals = rest.filter(
		(other) =>
			(carriesTopic(other) ||
				sharesKeyword(other) ||
				(other.declaredScore >= best.declaredScore * AMBIGUITY_RATIO && rankOf(other) === rankOf(best))) &&
			unrelated(other),
	);
	const fittingRivals = all.filter(
		(other) => other !== best && !owningRivals.includes(other) && fitsAsWell(other) && !adopts(best.id, other.id),
	);
	const rivals = [...owningRivals, ...fittingRivals];
	// When the leader stands on another record that declares the same evidence, that record is
	// what provides it: the request names the part, and the whole would only add what it builds on.
	if (!best.exact && rivals.length === 0) {
		const part = rest.find(
			(other) =>
				rankOf(other) === rankOf(best) &&
				other.meetsPhrase &&
				other.declaredScore >= best.declaredScore * AMBIGUITY_RATIO &&
				adopts(best.id, other.id) &&
				!adopts(other.id, best.id),
		);
		if (part) {
			return {
				request,
				status: 'selected',
				chosen: part,
				reason: `${evidenceText(part)} matches; \`${best.id}\` matches as well but builds on it, so this record is what provides it`,
			};
		}
	}
	if (rivals.length === 0 || best.exact) {
		return {
			request,
			status: 'selected',
			chosen: best,
			reason: best.exact
				? 'the request is its exact id or title'
				: `${evidenceText(best)} matches, and no other record matches with evidence as strong`,
		};
	}
	const named = [best, ...rivals]
		.slice(0, RECOVERY_CANDIDATES)
		.map((candidate) => `${candidate.id}: ${candidate.evidence}`)
		.join(', ');
	return {
		request,
		status: 'ambiguous',
		candidates: [best, ...rivals].slice(0, RECOVERY_CANDIDATES),
		reason:
			owningRivals.length > 0
				? `${rivals.length + 1} records match about equally (${named}) and none adopts another`
				: `\`${best.id}\` has the strongest evidence, but the request fits other records as well (${named})`,
	};
}

function selectEveryday(registry: Registry, request: string, all: readonly Candidate[]): Selection | undefined {
	const reading = everydayReadingOf(request, registry.patterns);
	if (!reading) return undefined;
	if (reading.kind === 'uncovered') {
		return {
			request,
			status: 'uncovered',
			topic: reading.topic,
			nearest: reading.records,
			reason: `no record covers ${reading.topic}`,
		};
	}
	const named = all.filter((candidate) => candidate.place !== null).sort(byEvidence);
	const [chosen] = named;
	if (!chosen) return undefined;
	if (reading.kind === 'topic') {
		return {
			request,
			status: 'ambiguous',
			candidates: named.slice(0, RECOVERY_CANDIDATES),
			reason: `"${reading.phrase}" is a topic that ${named.length} records answer in different ways`,
		};
	}
	const reason = `it is registered for the everyday request "${reading.phrase}"`;
	return reading.kind === 'set'
		? { request, status: 'set', set: reading.set, chosen: named, reason }
		: { request, status: 'selected', chosen, reason };
}

function evidenceText(candidate: Candidate): string {
	const via = candidate.synonyms.length > 0 ? ` (through the synonym ${candidate.synonyms.join(', ')})` : '';
	switch (candidate.evidence) {
		case 'everyday':
			return `the everyday phrase "${candidate.matched[0]}"`;
		case 'name':
			return `its name${via}`;
		case 'capability':
			return `its declared capability "${candidate.matched[0]}"${via}`;
		case 'keyword':
			return `its keyword "${candidate.matched[0]}"${via}`;
		case 'overlap':
			return `most of the request is in its own name and capabilities (${candidate.matched.join(', ')})`;
		default:
			return 'its description';
	}
}

export interface TargetDescription {
	/** Infrastructure the target has (need ids or technologies); null = not described, everything unknown. */
	provides: ReadonlySet<string> | null;
	/** Infrastructure the target is known to lack. Anything in neither list is unknown, never absent. */
	lacks: ReadonlySet<string>;
	/** Records the target already has an equivalent of: satisfied, never built again. */
	existing: ReadonlySet<string>;
}

export interface AssemblyRequest {
	/** Canonical ids, each with what asked for it: `id` (the caller named it) or the capability request. */
	roots: ReadonlyMap<string, readonly string[]>;
	conditions: ConditionDecisions;
	selected: ReadonlySet<string>;
	excluded: ReadonlySet<string>;
	target: TargetDescription;
}

export type StepAction = 'implement' | 'perform';

export interface PlanStep {
	id: string;
	kind: EntityKind;
	tier: PatternTier;
	/** A pattern is implemented; a workflow is a procedure performed against the project. */
	action: StepAction;
	requestedAs: readonly string[];
	reasons: StepReason[];
	generalizations: string[];
	/** What adopting this step takes, under the caller's settled conditions. */
	needs: ResolvedNeed[];
	/** Required needs it declares (itself or through a generalization) that the target lacks. */
	blockedBy: ResolvedNeed[];
	/** Requested or adopted steps that stand on a blocked step (transitively). */
	affects: string[];
}

export type NeedStatus = 'provided' | 'lacking' | 'unknown' | 'pin-mismatch';

export interface Plan {
	roots: { id: string; requestedAs: readonly string[] }[];
	/** Requested principles: they constrain the work and are never steps. */
	requestedPrinciples: string[];
	steps: PlanStep[];
	adoption: Adoption;
	principles: AppliedAssumption[];
	conventions: AppliedAssumption[];
	needs: { need: ResolvedNeed; status: NeedStatus | null }[];
	/** Conditions this plan meets that the caller has not settled, by id. */
	unresolved: Condition[];
	/** Condition ids the caller settled that this plan does not meet. */
	irrelevantConditions: string[];
	/** Selected or excluded ids that are not records. */
	unknownIds: string[];
	blocked: PlanStep[];
}

export function assemble(registry: Registry, request: AssemblyRequest): Plan {
	const graph = graphOf(registry);
	const known = (id: string) => graph.byId.has(id);
	const rootIds = [...request.roots.keys()].filter(known);
	const requestedPrinciples = rootIds.filter((id) => graph.byId.get(id)?.kind === 'principle');
	const adoptable = rootIds.filter((id) => !requestedPrinciples.includes(id));
	const context = {
		conditions: request.conditions,
		selected: request.selected,
		existing: request.target.existing,
		excluded: request.excluded,
	};
	const adoption: Adoption = graph.adopt(adoptable, context);
	const target = request.target;
	const statusOf = (need: ResolvedNeed): NeedStatus | null => {
		if (target.lacks.has(need.need)) return 'lacking';
		if (target.provides === null) return target.lacks.size > 0 ? 'unknown' : null;
		const fit = targetProvides(target.provides, need);
		if (fit.provided) return 'provided';
		return fit.pinMismatch ? 'pin-mismatch' : 'unknown';
	};
	const stepNeeds = new Map(
		adoption.steps.map((id) => [id, resolveNeeds(graph.needSources(id, context), [id])] as const),
	);
	// A step is blocked by a required need it carries itself (or through its generalization) that the
	// target lacks; what stands on it is affected, never silently kept or dropped.
	const ownOrigins = (id: string) => new Set([id, ...graph.generalizations(id)]);
	const blockedBy = new Map(
		adoption.steps.map((id) => {
			const origins = ownOrigins(id);
			return [
				id,
				(stepNeeds.get(id) ?? []).filter(
					(need) =>
						need.level === 'required' &&
						need.sources.some((source) => source.level === 'required' && origins.has(source.origin)) &&
						(statusOf(need) === 'lacking' || statusOf(need) === 'pin-mismatch'),
				),
			] as const;
		}),
	);
	const dependents = (id: string): string[] => {
		const found = new Set<string>();
		const visit = (current: string) => {
			for (const reason of adoption.reasons.get(current) ?? []) {
				if ((reason.kind === 'builds_on' || reason.kind === 'part_of') && !found.has(reason.from)) {
					found.add(reason.from);
					visit(reason.from);
				}
			}
		};
		visit(id);
		return adoption.steps.filter((step) => found.has(step));
	};
	const steps: PlanStep[] = adoption.steps.map((id) => {
		const record = graph.byId.get(id) as PatternRecord;
		const blocked = blockedBy.get(id) ?? [];
		return {
			id,
			kind: record.kind,
			tier: record.tier,
			action: record.kind === 'workflow' ? 'perform' : 'implement',
			requestedAs: request.roots.get(id) ?? [],
			reasons: adoption.reasons.get(id) ?? [],
			generalizations: adoption.generalizations.get(id) ?? [],
			needs: stepNeeds.get(id) ?? [],
			blockedBy: blocked,
			affects: blocked.length > 0 ? dependents(id) : [],
		};
	});
	const met = new Map<string, Condition>();
	for (const id of [...adoption.steps])
		for (const condition of graph.conditionsOf(id)) met.set(condition.id, condition);
	for (const entry of adoption.open)
		for (const proposal of entry.proposedBy) met.set(proposal.condition.id, proposal.condition);
	const unresolved = [...met.values()]
		.filter((condition) => !request.conditions.has(condition.id))
		.filter(
			(condition) =>
				// A condition under a settled or adopted path is moot once its constituent is a step.
				condition.origin.kind === 'need' || !adoption.steps.includes(condition.origin.to),
		)
		.sort((a, b) => (a.id < b.id ? -1 : 1));
	return {
		roots: rootIds.map((id) => ({ id, requestedAs: request.roots.get(id) ?? [] })),
		requestedPrinciples,
		steps,
		adoption,
		principles: adoption.assumptions.filter((entry) => entry.kind === 'principle'),
		conventions: adoption.assumptions.filter((entry) => entry.kind !== 'principle'),
		needs: adoption.needs.map((need) => ({ need, status: statusOf(need) })),
		unresolved,
		irrelevantConditions: [...request.conditions.keys()].filter((id) => !met.has(id)).sort(),
		unknownIds: [...request.selected, ...request.excluded, ...request.target.existing].filter((id) => !known(id)),
		blocked: steps.filter((step) => step.blockedBy.length > 0),
	};
}

/** Why a step is in the plan, every reason kept, the causes first and context after. */
export function stepReasonText(step: PlanStep): string {
	const parts = step.reasons.map((reason) => {
		const via =
			'inheritedFrom' in reason && reason.inheritedFrom ? ` (inherited from \`${reason.inheritedFrom}\`)` : '';
		switch (reason.kind) {
			case 'requested':
				return step.requestedAs.length > 0
					? `requested (${step.requestedAs.map((as) => (as === 'id' ? 'by id' : `"${as}"`)).join(', ')})`
					: 'requested';
			case 'builds_on':
				return `\`${reason.from}\` builds on it${via}`;
			case 'part_of':
				return reason.binding === 'required'
					? `required part of \`${reason.from}\`${via}`
					: reason.binding === 'condition'
						? `conditional part of \`${reason.from}\`${via}, required because \`${reason.condition?.id}\` is satisfied (${reason.condition?.when})`
						: `${reason.level} part of \`${reason.from}\`${via}, selected by the caller`;
			default:
				return `also a${reason.level === 'optional' ? 'n optional' : ' conditional'} part of \`${reason.from}\` (\`${reason.condition.id}\`, ${reason.state})`;
		}
	});
	return parts.join('; ');
}
