/**
 * The words and links of the landing page's drawn sections (engineering disciplines, showcases,
 * stack), resolved in the build for the locale being written. Only `+page.server.ts` imports this
 * module's values, so the words travel in the file once, in one language, instead of in the script
 * in all three. Components import only its types.
 */
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { navItems } from '#lib/nav/nav.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain, showcases } from '#lib/showcases/catalog/registry.ts';

/** The published main pages the landing presents as engineering disciplines, in navigation order. */
export const DISCIPLINE_HREFS = ['/ontology', '/code-garden', '/ced', '/scalability', '/assurance'] as const;
export type DisciplineHref = (typeof DISCIPLINE_HREFS)[number];

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

/** Each discipline's label is its navigation entry's own message; `why` says what it is for. */
const DISCIPLINE_WORDS: Record<DisciplineHref, { label: Words; why: Words }> = {
	'/ontology': { label: m.nav_ontology, why: m.home_discipline_ontology_why },
	'/code-garden': { label: m.nav_code_garden, why: m.home_discipline_code_garden_why },
	'/ced': { label: m.nav_ced, why: m.home_discipline_ced_why },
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

export interface Capability {
	icon: string;
	label: string;
	desc: string;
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
	taxonomy: {
		title: string;
		subtitle: string;
		zones: Array<{ name: string; capabilities: Capability[] }>;
	};
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

export function homeGateways(locale: Locale): HomeGateways {
	const opts = { locale };
	const href = (path: string) => localizeHref(path, opts);
	const say = (words: Words) => words({}, opts);
	const navHrefs = navItems.map((item) => item.href);
	const disciplines = navHrefs.filter((path): path is DisciplineHref =>
		(DISCIPLINE_HREFS as readonly string[]).includes(path),
	);
	if (disciplines.length !== DISCIPLINE_HREFS.length)
		throw new Error('A landing discipline is no longer a main navigation entry');

	return {
		disciplines: {
			title: m.home_disciplines_title({}, opts),
			subtitle: m.home_disciplines_subtitle({}, opts),
			open: m.home_disciplines_open({}, opts),
			gateways: disciplines.map((path, i) => ({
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
			directions: groupByDomain().map(({ domain, cards }) => ({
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
		taxonomy: {
			title: m.home_taxonomy_title({}, opts),
			subtitle: m.home_taxonomy_subtitle({}, opts),
			zones: [
				{
					name: m.home_taxonomy_zone_runtime({}, opts),
					capabilities: [
						{ icon: 'i-lucide-zap', label: m.home_taxonomy_cap_runtime_label({}, opts), desc: 'Bun' },
						{
							icon: 'i-lucide-container',
							label: m.home_taxonomy_cap_containers_label({}, opts),
							desc: 'Podman (rootless)',
						},
						{
							icon: 'i-lucide-rocket',
							label: m.home_taxonomy_cap_deployment_label({}, opts),
							desc: 'Container / Serverless',
						},
					],
				},
				{
					name: m.home_taxonomy_zone_structure({}, opts),
					capabilities: [
						{ icon: 'i-lucide-blocks', label: m.home_taxonomy_cap_framework_label({}, opts), desc: 'SvelteKit 3' },
						{
							icon: 'i-lucide-sparkles',
							label: m.home_taxonomy_cap_reactive_ui_label({}, opts),
							desc: 'Svelte 5 runes',
						},
						{ icon: 'i-lucide-check-check', label: m.home_taxonomy_cap_lint_label({}, opts), desc: 'Biome' },
					],
				},
				{
					name: m.home_taxonomy_zone_data({}, opts),
					capabilities: [
						{
							icon: 'i-lucide-database',
							label: m.home_taxonomy_cap_relational_db_label({}, opts),
							desc: 'PostgreSQL via Neon',
						},
						{ icon: 'i-lucide-share-2', label: m.home_taxonomy_cap_graph_db_label({}, opts), desc: 'Neo4j Aura' },
						{ icon: 'i-lucide-layers', label: m.home_taxonomy_cap_orm_label({}, opts), desc: 'Drizzle' },
						{ icon: 'i-lucide-cloud', label: m.home_taxonomy_cap_storage_label({}, opts), desc: 'Cloudflare R2' },
					],
				},
				{
					name: m.home_taxonomy_zone_interface({}, opts),
					capabilities: [
						{ icon: 'i-lucide-paintbrush', label: m.home_taxonomy_cap_atomic_css_label({}, opts), desc: 'UnoCSS' },
						{ icon: 'i-lucide-component', label: m.home_taxonomy_cap_headless_ui_label({}, opts), desc: 'Bits UI' },
						{ icon: 'i-lucide-box', label: m.home_taxonomy_cap_3d_label({}, opts), desc: 'Three.js + Threlte' },
					],
				},
				{
					name: m.home_taxonomy_zone_behavior({}, opts),
					capabilities: [
						{ icon: 'i-lucide-shield', label: m.home_taxonomy_cap_auth_label({}, opts), desc: 'Better Auth' },
						{
							icon: 'i-lucide-file-check',
							label: m.home_taxonomy_cap_forms_label({}, opts),
							desc: 'Superforms + Valibot',
						},
						{ icon: 'i-lucide-languages', label: m.home_taxonomy_cap_i18n_label({}, opts), desc: 'Paraglide' },
					],
				},
				{
					name: m.home_taxonomy_zone_intelligence({}, opts),
					capabilities: [
						{ icon: 'i-lucide-brain', label: m.home_taxonomy_cap_llm_label({}, opts), desc: 'Vercel AI SDK' },
						{
							icon: 'i-lucide-network',
							label: m.home_taxonomy_cap_graph_rag_label({}, opts),
							desc: 'Recursive retrieval',
						},
					],
				},
			],
		},
	};
}
