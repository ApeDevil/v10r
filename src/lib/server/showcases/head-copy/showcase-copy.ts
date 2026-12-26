import type { Locale } from '#lib/i18n/index.ts';
import type { LabelFn } from '#lib/nav/types.ts';
import { type ShowcaseCard, showcases } from '#lib/showcases/catalog/registry.ts';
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

export function pathAndAncestors(pathname: string): string[] {
	const parts = pathname.split('/').filter(Boolean);
	return parts.slice(1).map((_, index) => `/${parts.slice(0, parts.length - index).join('/')}`);
}

export function cardOf(trail: string[]): ShowcaseCard | undefined {
	return showcases.find(({ href }) => trail.includes(href));
}

export function sayIn(locale: Locale) {
	return (label: LabelFn) => (label as (inputs: object, options: { locale: Locale }) => string)({}, { locale });
}

export function showcaseSummary(pathname: string, locale: Locale): { title: string; description: string } | null {
	const trail = pathAndAncestors(pathname);
	const card = cardOf(trail);
	const copyPath = trail.find((path) => path in HEAD_COPY[locale]);
	const copy = copyPath ? HEAD_COPY[locale][copyPath] : undefined;
	const group = card ? sayIn(locale)(card.title) : '';
	const title = copy?.title ?? group;
	const description = copy?.see ?? (card ? sayIn(locale)(card.description) : '');
	if (!title) return null;
	return { title: group && group !== title ? `${title} - ${group}` : title, description };
}
