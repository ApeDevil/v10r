const BYTE_ORDER_MARK = /^\uFEFF/;
const LINE_ENDS = /\r\n?|\n/g;

/** The text as a browser's text field holds it: every line end is one character, and no byte order mark. */
export const shownText = (stored: string) => stored.replace(BYTE_ORDER_MARK, '').replace(LINE_ENDS, '\n');

const lineEndsOf = (text: string) => text.match(LINE_ENDS) ?? [];

function mostUsed(lineEnds: readonly string[]): string {
	const count = (searched: string) => lineEnds.filter((lineEnd) => lineEnd === searched).length;
	return ['\n', '\r\n', '\r'].reduce((most, other) => (count(other) > count(most) ? other : most));
}

/** Where a place in the text lies after something else in the text was changed. */
export function placeAfterChange(before: string, after: string, place: number): number {
	const rest = Math.min(before.length, after.length);
	let start = 0;
	while (start < rest && before[start] === after[start]) start++;
	if (place <= start) return place;
	let end = 0;
	while (end < rest - start && before.at(-1 - end) === after.at(-1 - end)) end++;
	return place >= before.length - end ? place + after.length - before.length : start;
}

/** What to store after typing: lines nobody touched keep their line ends, and new ones get the file's usual one. */
export function typedInto(stored: string, typed: string): string {
	const shown = shownText(stored);
	if (stored === shown) return typed;

	let start = 0;
	while (start < shown.length && shown[start] === typed[start]) start++;
	let end = 0;
	const rest = Math.min(shown.length, typed.length) - start;
	while (end < rest && shown.at(-1 - end) === typed.at(-1 - end)) end++;

	const before = lineEndsOf(stored);
	const usual = mostUsed(before);
	const lines = typed.split('\n');
	const kept = lineEndsOf(typed.slice(0, start)).length;
	const keptFromEnd = lines.length - 1 - lineEndsOf(typed.slice(typed.length - end)).length;
	const lineEndAt = (line: number) => {
		if (line < kept) return before[line];
		return line < keptFromEnd ? usual : before[before.length - (lines.length - 1 - line)];
	};
	const text = lines.map((line, at) => (at < lines.length - 1 ? line + lineEndAt(at) : line)).join('');
	return (stored.match(BYTE_ORDER_MARK)?.[0] ?? '') + text;
}
