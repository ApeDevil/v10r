/** One change of a text, and what is selected after it. */
export interface TextChange {
	from: number;
	to: number;
	text: string;
	selected: readonly [number, number];
}

export type MarkdownTool = 'heading' | 'bold' | 'list' | 'checkbox' | 'link' | 'table';

/** What the tools write where nothing is selected. */
export interface ToolWords {
	link: string;
	column: string;
}

/** The field a text is typed in, as the tools beside it see it. */
export interface EditedField {
	read: () => Selected | null;
	change: (change: TextChange) => void;
	selectText: (start: number, end: number) => void;
}

/** A text as its field shows it, and what is selected in it. */
interface Selected {
	text: string;
	start: number;
	end: number;
}

const DEEPEST_CHOSEN_HEADING = 3;
const HEADING = /^ {0,3}(#{1,6})[ \t]+/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const TASK = /^(?:[ \t]|>)*(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\](?=\s)/;
const ADDRESS = /^(?:https?:\/\/|mailto:)\S+$/i;
const LIST_MARK = /^(\s*)(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;

function changedLines({ text, start, end }: Selected, change: (lines: string[]) => string[]): TextChange {
	const from = text.lastIndexOf('\n', start - 1) + 1;
	const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
	const lineEnd = text.indexOf('\n', last);
	const to = lineEnd < 0 ? text.length : lineEnd;
	const before = text.slice(from, to);
	const next = change(before.split('\n')).join('\n');
	const cursor = Math.max(from, start + next.length - before.length);
	return { from, to, text: next, selected: start === end ? [cursor, cursor] : [from, from + next.length] };
}

function headed(lines: string[]): string[] {
	const level = lines[0].match(HEADING)?.[1].length ?? 0;
	const next = level >= DEEPEST_CHOSEN_HEADING ? '' : `${'#'.repeat(level + 1)} `;
	return lines.map((line) => (line.trim() || lines.length === 1 ? next + line.replace(HEADING, '') : line));
}

function listed(lines: string[], mark: string, isMarked: (line: string) => boolean): string[] {
	const written = lines.length === 1 ? lines : lines.filter((line) => line.trim());
	const isListed = written.every(isMarked);
	return lines.map((line) => {
		if (!written.includes(line)) return line;
		const [, indent = line.match(/^\s*/)?.[0] ?? ''] = line.match(LIST_MARK) ?? [];
		return `${indent}${isListed ? '' : mark}${line.replace(LIST_MARK, '').trimStart()}`;
	});
}

function bold({ text, start, end }: Selected): TextChange {
	const words = text.slice(start, end);
	if (text.slice(start - 2, start) === '**' && text.slice(end, end + 2) === '**')
		return { from: start - 2, to: end + 2, text: words, selected: [start - 2, end - 2] };
	const [, before, inner, after] = words.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ['', '', words, ''];
	const at = start + before.length + 2;
	return { from: start, to: end, text: `${before}**${inner}**${after}`, selected: [at, at + inner.length] };
}

function link({ text, start, end }: Selected, words: string): TextChange {
	const chosen = text.slice(start, end);
	if (ADDRESS.test(chosen)) {
		return {
			from: start,
			to: end,
			text: `[${words}](${chosen})`,
			selected: [start + 1, start + 1 + words.length],
		};
	}
	const shown = chosen || words;
	const address = 'https://';
	const at = start + shown.length + 3;
	return { from: start, to: end, text: `[${shown}](${address})`, selected: [at, at + address.length] };
}

function table({ text, end }: Selected, column: string): TextChange {
	const lineEnd = text.indexOf('\n', end);
	const at = lineEnd < 0 ? text.length : lineEnd;
	const lineBefore = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
	const gap = lineBefore.trim() ? '\n\n' : '';
	const empty = `| ${' '.repeat(column.length + 2)} | ${' '.repeat(column.length + 2)} |`;
	const rule = `| ${'-'.repeat(column.length + 2)} | ${'-'.repeat(column.length + 2)} |`;
	const rows = [`| ${column} 1 | ${column} 2 |`, rule, empty, empty].join('\n');
	const from = at + gap.length + 2;
	return { from: at, to: at, text: `${gap}${rows}\n`, selected: [from, from + column.length + 2] };
}

/** What a tool does to the text around the selection. A second use of the same one mostly takes it back. */
export function toolChange(tool: MarkdownTool, selected: Selected, words: ToolWords): TextChange {
	switch (tool) {
		case 'heading':
			return changedLines(selected, headed);
		case 'list':
			return changedLines(selected, (lines) =>
				listed(lines, '- ', (line) => LIST_MARK.test(line) && !TASK.test(`${line} `)),
			);
		case 'checkbox':
			return changedLines(selected, (lines) => listed(lines, '- [ ] ', (line) => TASK.test(`${line} `)));
		case 'bold':
			return bold(selected);
		case 'link':
			return link(selected, words.link);
		case 'table':
			return table(selected, words.column);
	}
}

/** The lines outside of code, each with its place in the text. */
function writtenLines(text: string): { line: string; at: number }[] {
	const lines: { line: string; at: number }[] = [];
	let fence = '';
	let at = 0;
	for (const line of text.split('\n')) {
		const mark = line.match(FENCE)?.[1] ?? '';
		if (fence) {
			if (mark.startsWith(fence) && !line.trim().slice(mark.length)) fence = '';
		} else if (mark) fence = mark;
		else lines.push({ line, at });
		at += line.length + 1;
	}
	return lines;
}

export interface OutlineEntry {
	level: number;
	title: string;
	at: number;
}

export const outlineOf = (text: string): OutlineEntry[] =>
	writtenLines(text).flatMap(({ line, at }) => {
		const mark = line.match(HEADING);
		const title =
			mark &&
			line
				.slice(mark[0].length)
				.replace(/[ \t]+#+[ \t]*$/, '')
				.replace(/[*_`]/g, '')
				.trim();
		return mark && title ? [{ level: mark[1].length, title, at }] : [];
	});

/** Where the mark of each checkbox stands, in the order in which a preview draws them. */
export const taskPlaces = (text: string): number[] =>
	writtenLines(text).flatMap(({ line, at }) => {
		const task = line.match(TASK);
		return task ? [at + task[0].length - 2] : [];
	});

const LINK_ADDRESS = /\]\([^)\s]*\)/g;
const WORD = /[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu;

export const writtenWordCount = (text: string) => text.replace(LINK_ADDRESS, ']').match(WORD)?.length ?? 0;

/** Where the words stand, in any case. */
export function placesOf(text: string, sought: string): (readonly [number, number])[] {
	if (!sought) return [];
	const words = new RegExp(sought.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), 'giu');
	return Array.from(text.matchAll(words), ({ index, 0: found }) => [index, index + found.length] as const);
}

/** All replacements as one change, so that one step takes them back. */
export function replacedAll(text: string, sought: string, replacement: string): TextChange | null {
	const places = placesOf(text, sought);
	const [first, last] = [places[0], places.at(-1)];
	if (!first || !last) return null;
	let next = '';
	let kept = first[0];
	for (const [start, end] of places) {
		next += text.slice(kept, start) + replacement;
		kept = end;
	}
	return { from: first[0], to: last[1], text: next, selected: [first[0], first[0] + replacement.length] };
}
