/**
 * The words and links of the landing page's drawn sections (engineering disciplines,
 * showcases), resolved in the build for the locale being written. Only `+page.server.ts` imports this
 * module's values, so the words travel in the file once, in one language, instead of in the script
 * in all three. Components import only its types.
 */
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { DISCIPLINE_HREFS, type DisciplineHref } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain } from '#lib/showcases/catalog/directory.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

/** Each discipline's label is its navigation entry's own message; `why` says what it is for. */
const DISCIPLINE_WORDS: Record<DisciplineHref, { label: Words; why: Words }> = {
	'/ontology': { label: m.nav_ontology, why: m.home_discipline_ontology_why },
	'/code-garden': { label: m.nav_code_garden, why: m.home_discipline_code_garden_why },
	'/cost-efficiency': { label: m.nav_ced, why: m.home_discipline_ced_why },
	'/scalability': { label: m.nav_scalability, why: m.home_discipline_scalability_why },
	'/assurance': { label: m.nav_assurance, why: m.home_discipline_assurance_why },
};

/** Showcase titles each direction names on the landing; the rest are counted. */
const SHOWCASES_PER_DIRECTION = 3;

export interface DisciplineGateway {
	href: DisciplineHref;
	link: string;
	numeral: string;
	label: string;
	why: string;
}

export interface ShowcaseDirection {
	id: string;
	label: string;
	link: string;
	named: Array<{ title: string; link: string; icon: string }>;
	more: string | null;
}

export interface HomeGateways {
	disciplines: {
		title: string;
		subtitle: string;
		open: string;
		gateways: DisciplineGateway[];
	};
	showcases: {
		title: string;
		subtitle: string;
		link: string;
		cta: string;
		directions: ShowcaseDirection[];
		patternsLink: string;
		patternsCta: string;
		patternsDesc: string;
	};
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

export function homeGateways(locale: Locale): HomeGateways {
	const opts = { locale };
	const href = (path: string) => localizeHref(path, opts);
	const say = (words: Words) => words({}, opts);

	return {
		disciplines: {
			title: m.home_disciplines_title({}, opts),
			subtitle: m.home_disciplines_subtitle({}, opts),
			open: m.home_disciplines_open({}, opts),
			gateways: DISCIPLINE_HREFS.map((path, i) => ({
				href: path,
				link: href(path),
				numeral: NUMERALS[i],
				label: DISCIPLINE_WORDS[path].label({}, opts),
				why: DISCIPLINE_WORDS[path].why({}, opts),
			})),
		},
		showcases: {
			title: m.nav_showcases({}, opts),
			subtitle: m.home_showcases_subtitle({ count: showcases.length }, opts),
			link: href('/showcases'),
			cta: m.home_showcase_cta({}, opts),
			directions: groupByDomain(showcases).map(({ domain, cards }) => ({
				id: domain.id,
				label: say(domain.label),
				link: href(`/showcases#${domain.id}`),
				named: cards.slice(0, SHOWCASES_PER_DIRECTION).map((card) => ({
					title: say(card.title),
					link: href(card.href),
					icon: card.icon,
				})),
				more:
					cards.length > SHOWCASES_PER_DIRECTION
						? m.home_showcases_more({ count: cards.length - SHOWCASES_PER_DIRECTION }, opts)
						: null,
			})),
			patternsLink: href('/docs/pattern-library'),
			patternsCta: m.home_showcase_patterns_cta({}, opts),
			patternsDesc: m.home_showcase_patterns_desc({}, opts),
		},
	};
}
