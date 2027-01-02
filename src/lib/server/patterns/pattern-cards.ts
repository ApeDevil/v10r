import type { Locale } from '#lib/i18n/index.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import lexiconJson from '#patterns/lexicon.json';
import type { Lexicon } from '#patterns/lexicon.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { INFRASTRUCTURE_NEEDS, needDeclaration } from '#patterns/schema.ts';
import type { Catalog } from './catalog';
import { PATTERN_BY_ID, type PatternRecord, REGISTRY } from './registry';
import { sentenceOf } from './render';
import { showcasePage } from './shown-at';

const graph = graphOf(REGISTRY);

const NOT_PUBLIC = /^\/(admin|account|api|pair)(\/|$)|\[/;

const SHOWCASE_PLATES: ReadonlySet<string> = new Set(showcases.map((card) => card.href.slice('/showcases/'.length)));

const CATEGORY_PLATE: Readonly<Record<string, string>> = {
	architecture: 'cycle',
	'app-shell': 'shell',
	ui: 'ui',
	forms: 'forms',
	i18n: 'i18n',
	'docs-ax': 'ax',
	databases: 'db',
	'db-ops': 'db',
	identity: 'auth',
	'anti-abuse': 'abuse',
	'admin-privacy': 'privacy',
	crossings: 'external-service',
	services: 'external-service',
	agents: 'mcp',
	devices: 'external-service',
	ai: 'ai',
	'office-workflows': 'toolkits',
	analytics: 'analytics',
	notifications: 'notifications',
	jobs: 'jobs',
	pwa: 'pwa',
	viz: 'viz',
	'3d': '3d',
	content: 'read-aloud',
	desk: 'dynamic-attributes',
	integrations: 'external-service',
	'velocity-interaction': 'velocity',
	'velocity-data': 'velocity',
	'velocity-runtime': 'velocity',
	'velocity-measurement': 'observability',
	'integrity-truth': 'observability',
	'integrity-derivation': 'lexicon',
	'integrity-execution': 'jobs',
};

export interface PatternCard {
	id: string;
	title: string;
	plain: string;
	category: string;
	plate: string;
	live: string | null;
	maturity: string;
	terms: string;
}

export interface PatternArea {
	id: string;
	cards: PatternCard[];
}

const showcaseCardOf = (path: string) => showcasePage(path).match(/^\/showcases\/([^/]+)/)?.[1];

const isPublicDemo = (path: string) => {
	const card = showcaseCardOf(path);
	return !NOT_PUBLIC.test(path) && (!card || SHOWCASE_PLATES.has(card));
};

export function liveDemoOf(record: PatternRecord): string | null {
	return record.evidence.find((entry) => entry.kind === 'showcase' && isPublicDemo(entry.path))?.path ?? null;
}

export function plateOf(record: PatternRecord): string {
	const demo = liveDemoOf(record);
	return (demo && showcaseCardOf(demo)) || CATEGORY_PLATE[record.category];
}

const wordsOf = (text: string) =>
	text
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);

function searchTerms(record: PatternRecord, plain: string, locale: Locale): string {
	const shown = new Set(wordsOf(`${record.title} ${plain}`));
	const labels = (lexiconJson as unknown as Lexicon).entries
		.filter((entry) => entry.target.kind === 'record' && entry.target.id === record.id)
		.flatMap((entry) => entry.labels.filter((label) => label.lang === 'en' || label.lang === locale))
		.map((label) => label.text);
	const words = new Set([...record.keywords, ...record.capabilities, ...labels].flatMap(wordsOf));
	return [...words].filter((word) => !shown.has(word)).join(' ');
}

export function patternAreas(catalog: Catalog, locale: Locale): PatternArea[] {
	return catalog.groups.map((group) => ({
		id: REGISTRY.groups.find((entry) => entry.title === group.title)?.id ?? group.title,
		cards: group.categories
			.flatMap((category) => category.patterns)
			.map(({ id, title, maturity }) => {
				const record = PATTERN_BY_ID.get(id) as PatternRecord;
				const plain = sentenceOf(record);
				return {
					id,
					title,
					plain,
					category: record.category,
					plate: plateOf(record),
					live: liveDemoOf(record),
					maturity,
					terms: searchTerms(record, plain, locale),
				};
			}),
	}));
}

/** One card with a live demo from each category in turn, so the first cards show an area's range. */
export function spreadOut(cards: readonly PatternCard[]): PatternCard[] {
	const byCategory = new Map<string, PatternCard[]>();
	for (const card of [...cards.filter((entry) => entry.live), ...cards.filter((entry) => !entry.live)])
		byCategory.set(card.category, [...(byCategory.get(card.category) ?? []), card]);
	const columns = [...byCategory.values()];
	const rows = Math.max(...columns.map((column) => column.length));
	return Array.from({ length: rows }, (_, row) => columns.flatMap((column) => column[row] ?? [])).flat();
}

export interface PatternUse {
	when: string;
	avoid: string[];
	services: string[];
	buildsOn: Array<{ id: string; title: string }>;
	neededBy: Array<{ id: string; title: string }>;
}

const named = (id: string) => ({ id, title: graph.byId.get(id)?.title ?? id });

export function patternUse(record: PatternRecord): PatternUse {
	const services = record.needs.map(needDeclaration).filter((entry) => entry.level === 'required');
	return {
		when: record.when_to_use,
		avoid: record.avoid_when,
		services: services.map(({ need }) => INFRASTRUCTURE_NEEDS.find((entry) => entry.id === need)?.title ?? need),
		buildsOn: graph.edgesFrom(record.id, 'builds_on').map((edge) => named(edge.to)),
		neededBy: graph.edgesTo(record.id, 'builds_on').map((edge) => named(edge.from)),
	};
}
