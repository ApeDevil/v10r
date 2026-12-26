import type { Locale } from '#lib/i18n/index.ts';
import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import { PATTERN_BY_ID, patternsShownAt } from '#lib/server/patterns/index.ts';
import { type ShowcaseCard, type ShowcaseSublink, showcases } from '#lib/showcases/catalog/registry.ts';
import { resolveShowcaseDocs } from '#lib/showcases/catalog/resolve-docs.ts';
import type { ShowcaseHead, ShowcaseTabRow } from '#lib/showcases/head.ts';
import de from './de.json';
import en from './en.json';
import ru from './ru.json';

interface HeadCopy {
	title?: string;
	see?: string;
	use: string;
	first: string;
}

export const HEAD_COPY: Record<Locale, Record<string, HeadCopy>> = { en, de, ru };

export const PATTERN_OF_PAGE: Record<string, string> = {
	'/showcases/ui/components': 'component-system',
	'/showcases/ui/tokens': 'design-tokens',
	'/showcases/desk': 'desk-workspace',
	'/showcases/name-check': 'name-check',
	'/showcases/observability/budgets': 'performance-budget-ratchet',
	'/showcases/3d/intention-to-architecture': 'scroll-driven-spatial-transformation',
};

function pathAndAncestors(pathname: string): string[] {
	const parts = pathname.split('/').filter(Boolean);
	return parts.slice(1).map((_, index) => `/${parts.slice(0, parts.length - index).join('/')}`);
}

function patternOf(trail: string[]): ShowcaseHead['pattern'] {
	for (const path of trail) {
		const id = PATTERN_OF_PAGE[path] ?? patternsShownAt(path)[0]?.id;
		const record = id ? PATTERN_BY_ID.get(id) : undefined;
		if (record) return { id: record.id, title: record.title };
	}
	return null;
}

export function showcaseHead(pathname: string, locale: Locale): ShowcaseHead | null {
	const trail = pathAndAncestors(pathname);
	const copyPath = trail.find((path) => path in HEAD_COPY[locale]);
	if (!copyPath) return null;

	const say = (label: LabelFn) => (label as (inputs: object, options: { locale: Locale }) => string)({}, { locale });
	const copy = HEAD_COPY[locale][copyPath];
	const card: ShowcaseCard | undefined = showcases.find(({ href }) => trail.includes(href));
	const isTab = (path: string) => card?.sublinks?.some(({ href }) => href === path) ?? false;
	const isHub = card !== undefined && card.href in HEAD_COPY[locale] && !isTab(card.href);
	const section = card?.sublinks?.find(({ href }) => href !== card.href && href !== copyPath && trail.includes(href));
	const title = copy.title ?? (card ? say(card.title) : '');

	const rowOf = (links: ShowcaseSublink[], ariaLabel: string): ShowcaseTabRow => ({
		ariaLabel,
		tabs: links.map(({ label, href }) => ({ label: say(label), href, ...(href === card?.href && { exact: true }) })),
	});
	const tabRows =
		card?.sublinks && !isHub
			? [
					rowOf(card.sublinks, say(card.ariaLabel ?? card.title)),
					...(section?.children
						? [rowOf(section.children, m.showcase_subtabs_aria({ section: say(section.label) }, { locale }))]
						: []),
				]
			: [];

	return {
		title,
		breadcrumbs: [
			{ label: m.nav_home({}, { locale }), href: '/' },
			{ label: m.showcase_breadcrumb_showcases({}, { locale }), href: '/showcases' },
			...(card && copy.title ? [{ label: say(card.title), href: card.href }] : []),
			...(section ? [{ label: say(section.label), href: section.href }] : []),
			{ label: title },
		],
		see: copy.see ?? (card ? say(card.description) : ''),
		use: copy.use,
		first: copy.first,
		docs: resolveShowcaseDocs(pathname),
		pattern: patternOf(trail),
		tabRows,
	};
}

export function showcasePageTitle({ title, breadcrumbs }: ShowcaseHead): string {
	const group = breadcrumbs[2];
	return group.label === title ? title : `${title} - ${group.label}`;
}
