import { OfficeFileError, relationsOf, unpackOfficeFile } from './unpack-office-file.ts';
import {
	attributeOf,
	elementAt,
	elementsOf,
	isSwitchedOn,
	readXml,
	textOfElement,
	type XmlElement,
} from './xml-elements.ts';

export interface ReadLetter {
	markdown: string;
	/** Pictures and drawings, which stay in the original. */
	picturesLost: number;
}

interface Run {
	text: string;
	bold: boolean;
	italic: boolean;
	struck: boolean;
	link: string | null;
}

interface ListPlace {
	id: string;
	level: number;
}

interface ParagraphStyle {
	heading: number;
	list: ListPlace | null;
}

const DOCUMENT = 'word/document.xml';
const PART = /^word\/(?:document|styles|numbering|footnotes|endnotes)\.xml$|^word\/_rels\/document\.xml\.rels$/;
const DEEPEST_HEADING = 6;
const BOXES: Record<string, string> = { '☐': '- [ ] ', '☒': '- [x] ', '☑': '- [x] ' };

/** Marks that Markdown would take for its own. An underscore inside a word is none. */
const escaped = (text: string) =>
	text.replace(/[\\`*[\]]|<(?=[a-z/!?])|(?<![\p{L}\d])_|_(?![\p{L}\d])/giu, (mark) => `\\${mark}`);
const escapedStart = (text: string) =>
	text.replace(/^(#{1,6}(?=\s)|[-+>](?=\s)|\d+(?=[.)]\s))/, '\\$1').replace(/^\\(\d+)/, '$1\\');

function runText({ text, bold, italic, struck, link }: Run): string {
	const [, before, words, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? [];
	if (!words) return text;
	const marks = `${struck ? '~~' : ''}${bold ? '**' : ''}${italic ? '*' : ''}`;
	const marked = marks + escaped(words) + [...marks].reverse().join('');
	return before + (link ? `[${marked}](${link})` : marked) + after;
}

const isAlike = (a: Run, b: Run) =>
	a.bold === b.bold && a.italic === b.italic && a.struck === b.struck && a.link === b.link;

/** Word parts a sentence into many runs of the same look. */
function runsText(runs: readonly Run[]): string {
	const joined: Run[] = [];
	for (const run of runs) {
		const last = joined.at(-1);
		if (last && isAlike(last, run)) last.text += run.text;
		else joined.push({ ...run });
	}
	return joined.map(runText).join('');
}

const linkAddress = (target: string | undefined) =>
	target && /^(?:https?:|mailto:)/i.test(target)
		? target.replace(/[\s()<>]/g, (mark) => `%${mark.charCodeAt(0).toString(16).padStart(2, '0')}`)
		: null;

class Letter {
	picturesLost = 0;
	readonly #links: ReadonlyMap<string, string>;
	readonly #styles: ReadonlyMap<string, ParagraphStyle>;
	readonly #isNumbered: (place: ListPlace) => boolean;
	readonly #counts = new Map<string, number[]>();
	readonly #notes: { kind: string; id: string }[] = [];

	constructor(part: (name: string) => XmlElement | undefined) {
		this.#links = new Map(
			elementsOf(part(relationsOf(DOCUMENT)), 'Relationship').map(({ attributes }) => [
				attributes.Id,
				attributes.Target,
			]),
		);
		this.#styles = readStyles(part('word/styles.xml'));
		this.#isNumbered = readNumbering(part('word/numbering.xml'));
	}

	blocks(parent: XmlElement | undefined): string[] {
		const blocks: { text: string; isItem: boolean }[] = [];
		const read = (element: XmlElement) => {
			if (element.name === 'p') blocks.push(this.#paragraph(element));
			else if (element.name === 'tbl') blocks.push({ text: this.#table(element), isItem: false });
			else if (element.name === 'sdt') elementsOf(elementAt(element, 'sdtContent')).forEach(read);
			else if (element.name === 'ins' || element.name === 'customXml') elementsOf(element).forEach(read);
		};
		elementsOf(parent).forEach(read);
		const filled = blocks.filter(({ text }) => text.trim());
		return filled.reduce<string[]>((lines, { text, isItem }, at) => {
			if (at > 0 && !(isItem && filled[at - 1].isItem)) lines.push('');
			lines.push(text);
			return lines;
		}, []);
	}

	/** Foot and end notes stand at the end, behind the number that is in the text. */
	notes(part: (name: string) => XmlElement | undefined): string[] {
		const texts = new Map(
			['footnote', 'endnote'].flatMap((kind) =>
				elementsOf(part(`word/${kind}s.xml`), kind).map((note): [string, XmlElement] => [
					kind + attributeOf(note, 'id'),
					note,
				]),
			),
		);
		return this.#notes.map(
			({ kind, id }, at) =>
				`${at + 1}. ${this.blocks(texts.get(kind + id))
					.join(' ')
					.trim()}`,
		);
	}

	#paragraph(paragraph: XmlElement): { text: string; isItem: boolean } {
		const settings = elementAt(paragraph, 'pPr');
		const style = this.#styles.get(attributeOf(elementAt(settings, 'pStyle'), 'val') ?? '');
		const outline = attributeOf(elementAt(settings, 'outlineLvl'), 'val');
		const heading = outline === undefined ? (style?.heading ?? 0) : Number(outline) + 1;
		const list = listPlace(elementAt(settings, 'numPr'), style?.list);
		const runs = this.#runs(paragraph, null);
		if (heading >= 1 && heading <= DEEPEST_HEADING) {
			const words = runsText(runs.map((run) => ({ ...run, bold: false })))
				.replace(/\s+/g, ' ')
				.trim();
			return { text: words && `${'#'.repeat(heading)} ${words}`, isItem: false };
		}
		const text = runsText(runs)
			.replace(/[^\S\n]+\n/g, '\n')
			.trim();
		const box = BOXES[text[0]];
		if (box) return { text: box + text.slice(1).trim(), isItem: true };
		if (!list || !text) return { text: escapedStart(text), isItem: false };
		const indent = '    '.repeat(list.level);
		return { text: `${indent}${this.#mark(list)} ${text.replaceAll('\n', `\n${indent}  `)}`, isItem: true };
	}

	#mark(place: ListPlace): string {
		if (!this.#isNumbered(place)) return '-';
		const counts = (this.#counts.get(place.id) ?? []).slice(0, place.level + 1);
		counts[place.level] = (counts[place.level] ?? 0) + 1;
		this.#counts.set(place.id, counts);
		return `${counts[place.level]}.`;
	}

	#runs(parent: XmlElement, link: string | null): Run[] {
		return elementsOf(parent).flatMap((element): Run[] => {
			switch (element.name) {
				case 'r':
					return this.#run(element, link);
				case 'hyperlink':
					return this.#runs(element, linkAddress(this.#links.get(attributeOf(element, 'id') ?? '')) ?? link);
				case 'sdt':
					return this.#runs(elementAt(element, 'sdtContent') ?? element, link);
				case 'ins':
				case 'moveTo':
				case 'smartTag':
				case 'fldSimple':
				case 'customXml':
					return this.#runs(element, link);
				default:
					return [];
			}
		});
	}

	#run(run: XmlElement, link: string | null): Run[] {
		const look = elementAt(run, 'rPr');
		const text = elementsOf(run)
			.map((part) => {
				switch (part.name) {
					case 't':
						return textOfElement(part);
					case 'tab':
						return ' ';
					case 'br':
					case 'cr':
						return attributeOf(part, 'type') === 'page' ? '' : '\n';
					case 'noBreakHyphen':
						return '-';
					case 'footnoteReference':
					case 'endnoteReference':
						this.#notes.push({ kind: part.name.replace('Reference', ''), id: attributeOf(part, 'id') ?? '' });
						return ` (${this.#notes.length})`;
					case 'drawing':
					case 'pict':
					case 'object':
					case 'AlternateContent':
						this.picturesLost += 1;
						return '';
					default:
						return '';
				}
			})
			.join('');
		return text === ''
			? []
			: [
					{
						text,
						bold: isSwitchedOn(elementAt(look, 'b')),
						italic: isSwitchedOn(elementAt(look, 'i')),
						struck: isSwitchedOn(elementAt(look, 'strike')),
						link,
					},
				];
	}

	#table(table: XmlElement): string {
		const rows = elementsOf(table, 'tr').map((row) =>
			elementsOf(row, 'tc').flatMap((cell) => {
				const text = this.blocks(cell)
					.filter(Boolean)
					.join(' ')
					.replace(/\s*\n\s*/g, ' ')
					.replaceAll('|', '\\|');
				const spans = Number(attributeOf(elementAt(cell, 'tcPr', 'gridSpan'), 'val') ?? 1);
				return [text, ...Array.from({ length: Math.min(Math.max(spans, 1), 50) - 1 }, () => '')];
			}),
		);
		const width = Math.max(0, ...rows.map((row) => row.length));
		if (width === 0) return '';
		const line = (cells: readonly string[]) =>
			`| ${Array.from({ length: width }, (_, col) => cells[col] ?? '').join(' | ')} |`;
		const [head, ...body] = rows;
		return [line(head), line(Array.from({ length: width }, () => '---')), ...body.map(line)].join('\n');
	}
}

/** No list where the number is 0, which takes a paragraph out of the list of its style. */
function listPlace(settings: XmlElement | undefined, usual: ListPlace | null = null): ListPlace | null {
	const id = attributeOf(elementAt(settings, 'numId'), 'val') ?? usual?.id;
	const level = Number(attributeOf(elementAt(settings, 'ilvl'), 'val') ?? usual?.level ?? 0);
	return !id || id === '0' ? null : { id, level: Math.min(Math.max(level, 0), 8) };
}

/** Word stores the English names of its own styles in every language. */
function readStyles(styles: XmlElement | undefined): ReadonlyMap<string, ParagraphStyle> {
	return new Map(
		elementsOf(styles, 'style').map((style): [string, ParagraphStyle] => {
			const name = attributeOf(elementAt(style, 'name'), 'val') ?? '';
			const outline = attributeOf(elementAt(style, 'pPr', 'outlineLvl'), 'val');
			const [, level] = name.match(/^heading (\d)$/i) ?? [];
			const heading = /^title$/i.test(name) ? 1 : Number(level ?? (outline === undefined ? 0 : Number(outline) + 1));
			const list = listPlace(elementAt(style, 'pPr', 'numPr'));
			return [attributeOf(style, 'styleId') ?? '', { heading, list: heading ? null : list }];
		}),
	);
}

function readNumbering(numbering: XmlElement | undefined): (place: ListPlace) => boolean {
	const formats = new Map(
		elementsOf(numbering, 'abstractNum').map((list): [string | undefined, Map<number, string>] => [
			attributeOf(list, 'abstractNumId'),
			new Map(
				elementsOf(list, 'lvl').map((level) => [
					Number(attributeOf(level, 'ilvl')),
					attributeOf(elementAt(level, 'numFmt'), 'val') ?? '',
				]),
			),
		]),
	);
	const lists = new Map(
		elementsOf(numbering, 'num').map((list) => [
			attributeOf(list, 'numId'),
			formats.get(attributeOf(elementAt(list, 'abstractNumId'), 'val')),
		]),
	);
	return ({ id, level }) => !['bullet', 'none', undefined].includes(lists.get(id)?.get(level));
}

/** The text of a Word document as Markdown. Throws an `OfficeFileError`. */
export function readDocx(content: Uint8Array): ReadLetter {
	const parts = unpackOfficeFile(content, (name) => PART.test(name));
	const part = (name: string) => {
		const text = parts.get(name);
		return text === undefined ? undefined : readXml(text);
	};
	const body = elementAt(part(DOCUMENT), 'body');
	if (!body) throw new OfficeFileError('damaged');
	const letter = new Letter(part);
	const blocks = letter.blocks(body);
	const notes = letter.notes(part);
	const lines = notes.length > 0 ? [...blocks, '', '---', '', ...notes] : blocks;
	return { markdown: lines.length > 0 ? `${lines.join('\n')}\n` : '', picturesLost: letter.picturesLost };
}
