import type { Locale } from '#lib/i18n/index.ts';
import type { AdoptionAdvice, AdoptionDecision, PortfolioAdvice } from './supply-adoption.ts';
import adoptionRules from './supply-adoption-rules.json';
import type englishWords from './supply-adoption-words.en.json';
import { fillPhrase } from './supply-phrases.ts';

type LimitName = keyof typeof adoptionRules.limits;

interface RuleTranslation {
	limits: Record<LimitName, { unit: string; evidence: string; range: string }>;
	obligations: Record<AdoptionDecision, Partial<Record<string, readonly string[]>>>;
	unknown: readonly string[];
	sources: Record<string, string>;
	findings: Record<string, string>;
}

export type SupplyAdoptionWords = Omit<typeof englishWords, 'rules'> & { rules: RuleTranslation | null };

type LayerId = keyof SupplyAdoptionWords['layers'];

export const ADOPTION_LAYERS: { id: LayerId; decisions: AdoptionDecision[] }[] = [
	{ id: 'discovery', decisions: ['discovery'] },
	{ id: 'supply', decisions: ['code', 'data'] },
	{ id: 'initialization', decisions: ['initialization'] },
	{ id: 'suspension', decisions: ['suspension'] },
	{ id: 'retention', decisions: ['memory', 'storage'] },
];

const LIMIT_NAMES = Object.keys(adoptionRules.limits) as LimitName[];
const OUTCOME_ORDER = ['adopt', 'partial-adoption', 'measure-first', 'leave-unchanged'] as const;

export function adoptionPhrases(words: SupplyAdoptionWords, locale: Locale) {
	const texts = words.rules ?? adoptionRules;
	const measures: Record<string, string> = { ...words.inputs, ...words.measures };
	const parts: Partial<Record<AdoptionDecision, string>> = words.parts;
	const basisOf = (basis: string) => words.basis[basis as keyof typeof words.basis];
	const exact = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 4 });
	const round = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: value < 10 ? 2 : 0 });
	const span = ([low, high]: readonly [number, number], unit = ''): string => {
		const suffix = unit && ` ${unit}`;
		if (high === Number.POSITIVE_INFINITY)
			return low > 0 && low < high ? fillPhrase(words.spans.open, { low: round(low) + suffix }) : words.spans.unknown;
		return round(low) === round(high)
			? round(low) + suffix
			: fillPhrase(words.spans.range, { low: round(low), high: round(high) + suffix });
	};

	const evidence = (text: string): string => {
		if (!words.rules) return text;
		const [source, finding] = text.split(': ');
		return `${words.rules.sources[source] ?? source}: ${words.rules.findings[finding] ?? finding}`;
	};

	return {
		words,
		unknown: texts.unknown,
		measure: (name: string) => measures[name] ?? name,
		part: (decision: AdoptionDecision) => parts[decision],
		span,
		exact,
		basis: ({ basis, evidence: sources }: { basis: string; evidence: readonly string[] }) =>
			[basisOf(basis), ...sources.map(evidence)].join(' · '),
		obligations: ({ decision, choice, obligations }: AdoptionAdvice): readonly string[] =>
			obligations.length > 0 ? (words.rules?.obligations[decision][choice] ?? obligations) : [],
		limits: () =>
			LIMIT_NAMES.map((name) => {
				const { value, basis } = adoptionRules.limits[name];
				return fillPhrase(words.result.limit, {
					...texts.limits[name],
					basis: basisOf(basis),
					value: Array.isArray(value)
						? fillPhrase(words.spans.range, { low: exact(value[0]), high: exact(value[1]) })
						: exact(value as number),
				});
			}),
		overall: (overall: PortfolioAdvice['overall']): string =>
			OUTCOME_ORDER.map((outcome) => {
				const decisions = (Object.keys(overall) as AdoptionDecision[]).filter((name) => overall[name] === outcome);
				return (
					decisions.length &&
					`${words.outcomes[outcome]}: ${decisions.map((name) => words.decisions[name]).join(', ')}.`
				);
			})
				.filter(Boolean)
				.join(' '),
	};
}
