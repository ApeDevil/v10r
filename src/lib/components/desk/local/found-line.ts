import { wordsOf } from '#lib/workspace/document-index.ts';
import { endingOf } from './project-tree.ts';

/** The place in a document that a search found, cut out of its line. */
export interface FoundLine {
	before: string;
	word: string;
	after: string;
}

const SHOWN_BEFORE = 30;
const SHOWN_AFTER = 70;
const WORD = /[\p{L}\p{N}]+/gu;
const JSON_TEXT = /"(?:[^"\\]|\\.)*"/g;

/** A spreadsheet or a record is one long text of brackets, so only what is written in it counts as its lines. */
const linesOf = (path: string, text: string) =>
	endingOf(path) === '.json'
		? Array.from(text.matchAll(JSON_TEXT), ([written]) => written.slice(1, -1).replace(/\\(["\\/])/g, '$1'))
		: text.split(/\r\n|\r|\n/);

function cut(line: string, at: number, length: number): FoundLine {
	const before = line.slice(0, at).trimStart();
	const after = line.slice(at + length).trimEnd();
	return {
		before: before.length > SHOWN_BEFORE ? `…${before.slice(-SHOWN_BEFORE)}` : before,
		word: line.slice(at, at + length),
		after: after.length > SHOWN_AFTER ? `${after.slice(0, SHOWN_AFTER)}…` : after,
	};
}

/** The first line with all the words asked for, or else the first with one of them. */
export function foundLine(path: string, text: string, asked: string): FoundLine | null {
	const beginnings = [...wordsOf(asked)];
	let withOne: FoundLine | null = null;
	for (const line of linesOf(path, text.normalize('NFKC'))) {
		const found = Array.from(line.matchAll(WORD), ({ 0: word, index }) => ({ word, lower: word.toLowerCase(), index }));
		const first = found.find(({ lower }) => beginnings.some((beginning) => lower.startsWith(beginning)));
		if (!first) continue;
		const shown = cut(line, first.index, first.word.length);
		if (beginnings.every((beginning) => found.some(({ lower }) => lower.startsWith(beginning)))) return shown;
		withOne ??= shown;
	}
	return withOne;
}
