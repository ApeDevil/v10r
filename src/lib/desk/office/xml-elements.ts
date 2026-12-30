import { OfficeFileError } from './unpack-office-file.ts';

/** An element without the prefix of its name. Attributes keep theirs. */
export interface XmlElement {
	name: string;
	attributes: Readonly<Record<string, string>>;
	children: (XmlElement | string)[];
}

const DEEPEST = 256;
const NAME = String.raw`[\p{L}_][\p{L}\d_.:-]*`;
const PIECE = new RegExp(
	String.raw`<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[(?<data>[\s\S]*?)\]\]>|</(?<closed>${NAME})\s*>|<(?<opened>${NAME})(?<attributes>(?:\s+${NAME}\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(?<empty>/?)>|(?<text>[^<]+)`,
	'uy',
);
const ATTRIBUTE = new RegExp(String.raw`(${NAME})\s*=\s*(?:"([^"]*)"|'([^']*)')`, 'gu');
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/gi;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decoded(text: string): string {
	return text.replace(ENTITY, (whole, decimal?: string, hexadecimal?: string, named?: string) => {
		if (named) return NAMED[named.toLowerCase()];
		const code = decimal ? Number(decimal) : Number.parseInt(hexadecimal ?? '', 16);
		return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
	});
}

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

const attributesOf = (written = '') =>
	Object.fromEntries(
		[...written.matchAll(ATTRIBUTE)].map(([, name, one, other]) => [name, decoded(one ?? other ?? '')]),
	);

/** The root element. A document type is refused with everything it could define: no office file has one. */
export function readXml(text: string): XmlElement {
	const root: XmlElement = { name: '', attributes: {}, children: [] };
	const open = [root];
	PIECE.lastIndex = text.startsWith('\uFEFF') ? 1 : 0;
	while (PIECE.lastIndex < text.length) {
		const found = PIECE.exec(text)?.groups;
		if (!found) throw new OfficeFileError('damaged');
		const parent = open[open.length - 1];
		if (found.closed) {
			if (open.length === 1 || parent.name !== localName(found.closed)) throw new OfficeFileError('damaged');
			open.pop();
		} else if (found.opened) {
			const element = { name: localName(found.opened), attributes: attributesOf(found.attributes), children: [] };
			parent.children.push(element);
			if (!found.empty) open.push(element);
			if (open.length > DEEPEST) throw new OfficeFileError('damaged');
		} else if (found.data !== undefined) parent.children.push(found.data);
		else if (found.text) parent.children.push(decoded(found.text));
	}
	const element = root.children.find((child) => typeof child !== 'string');
	if (open.length > 1 || !element) throw new OfficeFileError('damaged');
	return element;
}

export const elementsOf = (parent: XmlElement | undefined, name?: string): XmlElement[] =>
	(parent?.children ?? []).filter(
		(child): child is XmlElement => typeof child !== 'string' && (name === undefined || child.name === name),
	);

/** The first element at the end of a path of names. */
export const elementAt = (parent: XmlElement | undefined, ...path: string[]): XmlElement | undefined =>
	path.reduce<XmlElement | undefined>((found, name) => elementsOf(found, name)[0], parent);

export const textOfElement = (element: XmlElement | undefined): string =>
	(element?.children ?? []).map((child) => (typeof child === 'string' ? child : textOfElement(child))).join('');

/** An attribute by its name without a prefix, which programs choose freely. */
export const attributeOf = (element: XmlElement | undefined, name: string): string | undefined =>
	element?.attributes[name] ??
	Object.entries(element?.attributes ?? {}).find(([written]) => localName(written) === name)?.[1];

/** A setting that is on when it is there, unless it says that it is not. */
export const isSwitchedOn = (element: XmlElement | undefined) =>
	element !== undefined && !['0', 'false', 'none', 'off'].includes(attributeOf(element, 'val') ?? '');
