import type { LexiconTarget } from './lexicon.ts';
import type { LexicalCandidate, LexicalResolution, LexicalSpan } from './lexicon-resolver.ts';
import type { PatternRecord } from './schema.ts';
import { lexicalResolution, type Scored } from './search.ts';

export const LEXICAL_NOTE_BOUNDS = { spans: 6, targets: 3 } as const;
export const LEXICAL_DETAIL_BOUNDS = { spans: 12, candidates: 5 } as const;

const targetText = (target: LexiconTarget) => `${target.kind}:${target.id}`;

function distinctTargets(candidates: readonly LexicalCandidate[]): LexiconTarget[] {
	const seen = new Map<string, LexiconTarget>();
	for (const candidate of candidates) seen.set(targetText(candidate.target), candidate.target);
	return [...seen.values()];
}

function boundedTargets(targets: readonly LexiconTarget[], separator: string): string {
	const shown = targets.slice(0, LEXICAL_NOTE_BOUNDS.targets).map(targetText).join(separator);
	const more = targets.length - LEXICAL_NOTE_BOUNDS.targets;
	return more > 0 ? `${shown} (+${more})` : shown;
}

function cautionOf(span: LexicalSpan): string | null {
	if (span.negated) return `"${span.written}" negated, not widened`;
	if (span.outcome === 'ambiguous')
		return `"${span.written}" ambiguous${span.declaredAmbiguity ? ' (declared)' : ''}: ${boundedTargets(distinctTargets(span.candidates), ' | ')}, not widened`;
	if (span.outcome === 'contextual') {
		const kinds = [...new Set(span.candidates.map((candidate) => candidate.kind))].join('/');
		return `"${span.written}" context only (${kinds}) → ${boundedTargets(distinctTargets(span.candidates), ', ')}`;
	}
	return null;
}

const REFUSAL_TEXT: Record<Extract<LexicalResolution, { status: 'refused' }>['reason'], string> = {
	'not-text': 'not text',
	'too-many-characters': 'characters',
	'too-many-tokens': 'words',
};

function refusalNote(resolution: Extract<LexicalResolution, { status: 'refused' }>): string {
	return `Lexicon: not read (over ${resolution.limit} ${REFUSAL_TEXT[resolution.reason]}); only the literal words were scored.`;
}

export function lexicalNote(resolution: LexicalResolution): string {
	if (resolution.status === 'refused') return refusalNote(resolution);
	const cautions = resolution.spans.map(cautionOf).filter((note): note is string => note !== null);
	if (cautions.length === 0) return '';
	const more = cautions.length - LEXICAL_NOTE_BOUNDS.spans;
	return `Lexicon: ${cautions.slice(0, LEXICAL_NOTE_BOUNDS.spans).join('; ')}${more > 0 ? `; +${more} more` : ''}.`;
}

function candidateDetail(candidate: LexicalCandidate): string {
	const via = candidate.refers ? `, refers to ${targetText(candidate.refers)}` : '';
	return `"${candidate.label}" (${candidate.kind}, ${candidate.lang}, ${candidate.origin}${via}) → ${targetText(candidate.target)}`;
}

function spanDetail(span: LexicalSpan): string {
	const flags = [span.negated ? 'negated' : '', span.declaredAmbiguity ? 'declared ambiguity' : '']
		.filter((flag) => flag.length > 0)
		.join(', ');
	const shown = span.candidates.slice(0, LEXICAL_DETAIL_BOUNDS.candidates);
	const omitted = span.candidates.length - shown.length + span.omittedCandidates;
	const steps = span.steps.length > 0 ? `; ${span.steps.join(', ')}` : '';
	return `- "${span.written}" [${span.start}-${span.end}] as "${span.form}"${steps} → **${span.outcome}**${flags ? ` (${flags})` : ''}: ${shown.map(candidateDetail).join('; ')}${omitted > 0 ? `; +${omitted} more` : ''}`;
}

export function lexicalDetail(resolution: LexicalResolution): string {
	if (resolution.status === 'refused') return `## Terms\n${refusalNote(resolution)}`;
	if (resolution.spans.length === 0)
		return '## Terms\nStatus **unmatched**: no lexicon term recognized; only the literal words were scored.';
	const shown = resolution.spans.slice(0, LEXICAL_DETAIL_BOUNDS.spans);
	const omitted = resolution.spans.length - shown.length + resolution.omittedSpans;
	const header = [
		`Status **${resolution.status}**`,
		resolution.targets.length > 0 ? `targets ${resolution.targets.map(targetText).join(', ')}` : '',
		resolution.contexts.length > 0 ? `context ${resolution.contexts.join(', ')}` : '',
	]
		.filter((part) => part.length > 0)
		.join(' · ');
	return `## Terms\n${header}. How the request was read; selection rules are unchanged.\n${shown.map(spanDetail).join('\n')}${omitted > 0 ? `\n_+${omitted} more span(s)._` : ''}`;
}

type Bridge = Scored['viaSynonym'][number];

function bridgeText(entry: Bridge): string {
	const lang = entry.label.lang === 'en' ? '' : `, ${entry.label.lang}`;
	return `${entry.said} → ${entry.phrase} (${entry.label.kind}${lang})`;
}

export function matchedTermsText(hit: Scored): string {
	const bridged = new Map(hit.viaSynonym.map((entry) => [entry.said, entry]));
	return hit.matchedTerms
		.map((said) => {
			const entry = bridged.get(said);
			return entry ? bridgeText(entry) : said;
		})
		.join(', ');
}

export const bridgedTermsText = (hit: Scored) => hit.viaSynonym.map(bridgeText).join(', ');

export function lexicalRecordSuggestions(text: string, patterns: readonly PatternRecord[], limit = 3): string[] {
	const resolution = lexicalResolution(text, patterns);
	if (resolution.status !== 'resolved') return [];
	const known = new Set(patterns.map((pattern) => pattern.id));
	return resolution.targets
		.filter((target) => target.kind === 'record' && known.has(target.id))
		.map((target) => target.id)
		.slice(0, limit);
}
