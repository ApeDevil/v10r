/**
 * Build-rendered HTML as a hast tree and back, for narration only. A page drawn in the build with
 * `svelte/server` (the `/cost-efficiency` and `/code-garden` perspectives) hands its markup over as a string;
 * narration reads that markup with the same tree walk it uses for the markdown pipeline, so what is
 * prose is decided by the content, never by where it came from.
 *
 * This is not a general HTML parser and is never given an author's or a visitor's text: it reads
 * markup that Svelte itself wrote in the same build, which is well formed, quotes every attribute
 * and escapes every `<` and `&` in text. Everything it parsed is written back exactly as it was
 * (each start tag and text run keeps its source), so the only change to a page is what narration
 * adds to it.
 */
import type { Comment, Element, ElementContent, Properties, Root, RootContent, Text } from 'hast';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { SKIP_ATTRIBUTE } from '#lib/read-aloud/prose.ts';

const VOID = new Set([
	'area',
	'base',
	'br',
	'col',
	'embed',
	'hr',
	'img',
	'input',
	'link',
	'meta',
	'source',
	'track',
	'wbr',
]);
/** Elements whose content is text up to their own closing tag. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);
const BOOLEAN = new Set(['hidden', 'open', 'disabled', 'checked', 'selected', 'inert', 'required', 'readonly']);
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Where a parsed node came from, so it is written back unchanged. */
interface Source {
	source?: string;
}

/** The markup as a tree: elements with hast properties, text decoded, comments kept. */
export function parseFragment(html: string): Root {
	const root: Root = { type: 'root', children: [] };
	const open: Array<Root | Element> = [root];
	const parent = () => open[open.length - 1];
	let index = 0;
	while (index < html.length) {
		const lt = html.indexOf('<', index);
		const textEnd = lt === -1 ? html.length : lt;
		if (textEnd > index) parent().children.push(text(html.slice(index, textEnd)));
		if (lt === -1) break;
		if (html.startsWith('<!--', lt)) {
			const end = html.indexOf('-->', lt + 4);
			const stop = end === -1 ? html.length : end;
			parent().children.push({ type: 'comment', value: html.slice(lt + 4, stop) } satisfies Comment);
			index = stop + 3;
			continue;
		}
		const tagEnd = html.indexOf('>', lt);
		if (tagEnd === -1) {
			parent().children.push(text(html.slice(lt)));
			break;
		}
		const tag = html.slice(lt, tagEnd + 1);
		index = tagEnd + 1;
		if (tag.startsWith('</')) {
			const name = tag.slice(2, -1).trim().toLowerCase();
			const at = open.findLastIndex((node) => node.type === 'element' && node.tagName === name);
			if (at > 0) open.length = at;
			continue;
		}
		const name = /^<([a-zA-Z][^\s/>]*)/.exec(tag)?.[1];
		if (!name) {
			parent().children.push(text(tag));
			continue;
		}
		const tagName = name.toLowerCase();
		const element: Element = {
			type: 'element',
			tagName,
			properties: properties(tag.slice(name.length + 1, tag.endsWith('/>') ? -2 : -1)),
			children: [],
			data: { source: tag } as unknown as Element['data'],
		};
		parent().children.push(element);
		if (VOID.has(tagName) || tag.endsWith('/>')) continue;
		if (RAW_TEXT.has(tagName)) {
			const close = html.toLowerCase().indexOf(`</${tagName}`, index);
			const stop = close === -1 ? html.length : close;
			if (stop > index) element.children.push({ type: 'raw', value: html.slice(index, stop) } as ElementContent);
			index = close === -1 ? stop : html.indexOf('>', close) + 1;
			continue;
		}
		open.push(element);
	}
	return root;
}

/** The tree as markup: parsed nodes exactly as they were read, added ones written by rehype. */
export function serializeFragment(root: Root): string {
	return root.children.map(serialize).join('');
}

function serialize(node: RootContent | ElementContent): string {
	const source = (node.data as Source | undefined)?.source;
	switch (node.type) {
		case 'text':
			return source ?? escapeText(node.value);
		case 'comment':
			return `<!--${node.value}-->`;
		case 'raw':
			return node.value;
		case 'element': {
			if (!source && node.tagName === 'template') return stringify(node);
			const start = source ? marked(source, node) : openingTag(node);
			if (source && (VOID.has(node.tagName) || source.endsWith('/>'))) return start;
			return `${start}${node.children.map(serialize).join('')}</${node.tagName}>`;
		}
		default:
			return '';
	}
}

/** A parsed tag that narration left out of every reading (an author's `never`) says so. */
function marked(source: string, node: Element): string {
	if (node.properties?.dataReadAloudSkip === undefined || source.includes(SKIP_ATTRIBUTE)) return source;
	return source.replace(/\/?>$/, (end) => ` ${SKIP_ATTRIBUTE}=""${end}`);
}

/** The opening tag of an element narration added, as rehype writes it. */
function openingTag(node: Element): string {
	const html = stringify({ ...node, children: [] });
	return html.slice(0, html.length - `</${node.tagName}>`.length);
}

const stringifier = unified().use(rehypeStringify, { allowDangerousHtml: true });
function stringify(node: Element): string {
	return stringifier.stringify({ type: 'root', children: [node] });
}

function text(source: string): Text {
	return { type: 'text', value: decode(source), data: { source } as unknown as Text['data'] };
}

/**
 * Attributes as hast properties, as far as narration reads them (`class`, `id`, `lang`, `hidden`,
 * `aria-hidden`, `data-*`); every other attribute is kept under its own name. The source tag is
 * what is written back, so this only has to be right for reading.
 */
function properties(attributes: string): Properties {
	const result: Properties = {};
	for (const [, name, double, single, bare] of attributes.matchAll(ATTRIBUTE)) {
		const key = name.toLowerCase();
		const value = decode(double ?? single ?? bare ?? '');
		if (key === 'class') result.className = value.split(/\s+/).filter(Boolean);
		else if (BOOLEAN.has(key)) result[key] = true;
		else if (key.startsWith('data-') || key.startsWith('aria-')) result[camel(key)] = value;
		else result[key] = value;
	}
	return result;
}

/** hast property name of a `data-*` or `aria-*` attribute (`aria-hidden` → `ariaHidden`). */
function camel(attribute: string): string {
	return attribute.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function decode(value: string): string {
	return value.replace(ENTITY, (whole, decimal?: string, hex?: string, named?: string) => {
		if (decimal) return String.fromCodePoint(Number(decimal));
		if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
		return NAMED[(named ?? '').toLowerCase()] ?? whole;
	});
}

function escapeText(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}
