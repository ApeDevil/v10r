import type { Element, ElementContent, Root, RootContent } from 'hast';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { baseLocale } from '#lib/paraglide/runtime.js';
import { parseFragment, serializeFragment } from '#lib/server/narration/index.ts';
import type { DoctrineCatalogue, TranslatedLocale } from './catalogue.ts';

type Reading = 'neutral' | 'english' | 'translated';

interface Drawing {
	translate: (english: string) => string | undefined;
	isPageWord: (text: string) => boolean;
}

const NOT_PROSE = new Set(['code', 'pre', 'svg', 'style', 'script', 'template']);
const WORD = /\p{L}{2,}/u;
const NUMERAL = /^[IVX]+$/;
const ENGLISH = ' lang="en"';
const HEADING = /^h[2-4]$/;

const collapsed = (text: string) => text.replace(/\s+/g, ' ').trim();

function wordsOf(copy: unknown, words = new Set<string>()): Set<string> {
	if (typeof copy === 'string') words.add(collapsed(copy));
	else if (copy && typeof copy === 'object') for (const value of Object.values(copy)) wordsOf(value, words);
	return words;
}

function retag(element: Element, change: (tag: string) => string) {
	const data = element.data as { source?: string } | undefined;
	if (data?.source) data.source = change(data.source);
}

function markEnglish(element: Element) {
	element.properties.lang = 'en';
	retag(element, (tag) => tag.replace(/^<[^\s/>]+/, (name) => name + ENGLISH));
}

function unmarkEnglish(element: Element) {
	delete element.properties.lang;
	retag(element, (tag) => tag.replace(ENGLISH, ''));
}

/** Reads one node inside an English part, translating what the catalogue holds. */
function readEnglish(node: ElementContent, drawing: Drawing): Reading {
	if (node.type === 'text') {
		const english = collapsed(node.value);
		if (!WORD.test(english) || NUMERAL.test(english)) return 'neutral';
		const translation = drawing.translate(english);
		if (translation === undefined) return drawing.isPageWord(english) ? 'translated' : 'english';
		const [, before, after] = /^(\s*)[\s\S]*?(\s*)$/.exec(node.value) ?? ['', '', ''];
		node.value = before + translation + after;
		delete node.data;
		return 'translated';
	}
	if (node.type !== 'element' || NOT_PROSE.has(node.tagName)) return 'neutral';
	const readings = node.children.map((child) => readEnglish(child, drawing));
	if (!readings.includes('english')) return readings.includes('translated') ? 'translated' : 'neutral';
	if (!readings.includes('translated')) return 'english';
	node.children = node.children.map((child, index) => {
		if (readings[index] !== 'english') return child;
		if (child.type === 'element') {
			markEnglish(child);
			return child;
		}
		return { type: 'element', tagName: 'span', properties: { lang: 'en' }, children: [child] } satisfies Element;
	});
	return 'translated';
}

function translateParts(parent: Root | Element, drawing: Drawing) {
	for (const node of parent.children as RootContent[]) {
		if (node.type !== 'element') continue;
		if (node.properties.lang !== 'en') translateParts(node, drawing);
		else if (readEnglish(node, drawing) !== 'english') unmarkEnglish(node);
	}
}

const holdsEnglish = (node: RootContent): boolean =>
	node.type === 'element' &&
	!NOT_PROSE.has(node.tagName) &&
	(node.properties.lang === 'en' || node.children.some(holdsEnglish));

/** Says once per section, under its heading, that a reference in it stayed English. */
function noteReferences(parent: Root | Element, note: string) {
	const sections = (parent.children as RootContent[]).filter(
		(node): node is Element => node.type === 'element' && node.tagName === 'section',
	);
	for (const section of sections) noteReferences(section, note);
	const first = parent.children.findIndex((node) => !sections.includes(node as Element) && holdsEnglish(node));
	if (first < 0) return;
	const heading = parent.children.findLastIndex(
		(node, index) => index < first && node.type === 'element' && HEADING.test(node.tagName),
	);
	(parent.children as ElementContent[]).splice(heading < 0 ? first : heading + 1, 0, {
		type: 'element',
		tagName: 'p',
		properties: { className: ['muted'], dataReadAloudSkip: '' },
		children: [{ type: 'text', value: note }],
	});
}

/**
 * Doctrine is written once, in English, and a page draws it inside `lang="en"`. For another locale
 * this puts the catalogue's translation in its place and leaves the mark, with a note, on the rest.
 */
export function translateDrawing(
	html: string,
	{ locale, catalogue, copy }: { locale: Locale; catalogue: DoctrineCatalogue; copy: unknown },
): string {
	if (locale === baseLocale) return html;
	const pageWords = wordsOf(copy);
	const tree = parseFragment(html);
	translateParts(tree, {
		translate: (english) => catalogue[english]?.[locale as TranslatedLocale],
		isPageWord: (text) => pageWords.has(text),
	});
	noteReferences(tree, m.nav_discipline_reference_note({}, { locale }));
	return serializeFragment(tree);
}
