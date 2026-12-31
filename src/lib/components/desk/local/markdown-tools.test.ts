import { describe, expect, it } from 'vitest';
import {
	type MarkdownTool,
	outlineOf,
	placesOf,
	replacedAll,
	type TextChange,
	taskPlaces,
	toolChange,
	writtenWordCount,
} from './markdown-tools.ts';

const WORDS = { link: 'link text', column: 'Column' };

const applied = (text: string, { from, to, text: next }: TextChange) => text.slice(0, from) + next + text.slice(to);

/** The selection stands between `‹` and `›`, or the cursor at `¦`. */
function used(tool: MarkdownTool, written: string): string {
	const text = written.replace(/[‹›¦]/g, '');
	const start = written.search(/[‹¦]/);
	const end = written.includes('›') ? written.indexOf('›') - 1 : start;
	const change = toolChange(tool, { text, start, end }, WORDS);
	const next = applied(text, change);
	const [from, to] = change.selected;
	return from === to
		? `${next.slice(0, from)}¦${next.slice(from)}`
		: `${next.slice(0, from)}‹${next.slice(from, to)}›${next.slice(to)}`;
}

describe('the tools for Markdown', () => {
	it('make a line a heading, a smaller one, and a plain line again', () => {
		expect(used('heading', 'a\nTi¦tle\nb')).toBe('a\n# Ti¦tle\nb');
		expect(used('heading', '# Ti¦tle')).toBe('## Ti¦tle');
		expect(used('heading', '### Ti¦tle')).toBe('Ti¦tle');
		expect(used('heading', '¦')).toBe('# ¦');
	});

	it('set and take back bold, around the words only', () => {
		expect(used('bold', 'a ‹word ›b')).toBe('a **‹word›** b');
		expect(used('bold', 'a **‹word›** b')).toBe('a ‹word› b');
		expect(used('bold', 'a ¦')).toBe('a **¦**');
	});

	it('turn lines into a list, into checkboxes, and back', () => {
		expect(used('list', '‹one\n\n  two›')).toBe('‹- one\n\n  - two›');
		expect(used('list', '‹- one\n- two›')).toBe('‹one\ntwo›');
		expect(used('checkbox', '‹- one\n2. two›')).toBe('‹- [ ] one\n- [ ] two›');
		expect(used('checkbox', '- [x] do¦ne')).toBe('do¦ne');
		expect(used('list', '- [ ] do¦ne')).toBe('- do¦ne');
		expect(used('checkbox', '¦')).toBe('- [ ] ¦');
	});

	it('make a link of words or of an address, with the missing part selected', () => {
		expect(used('link', 'see ‹here›')).toBe('see [here](‹https://›)');
		expect(used('link', '‹https://a.example/b›')).toBe('[‹link text›](https://a.example/b)');
	});

	it('put a table on lines of its own', () => {
		expect(used('table', 'te¦xt\nmore')).toBe(
			'text\n\n| ‹Column 1› | Column 2 |\n| -------- | -------- |\n|          |          |\n|          |          |\n\nmore',
		);
	});
});

describe('reading a Markdown text', () => {
	const text =
		'# One *big*\n\n```\n# not one\n- [ ] nor this\n```\n\n## Two ##\n- [ ] a\n  1. [x] b\n> - [X] c\n-[ ] d';

	it('lists the headings, not what stands in code', () => {
		expect(outlineOf(text)).toEqual([
			{ level: 1, title: 'One big', at: 0 },
			{ level: 2, title: 'Two', at: text.indexOf('## Two') },
		]);
	});

	it('finds the mark of every checkbox', () => {
		expect(taskPlaces(text).map((at) => text.slice(at - 1, at + 4))).toEqual(['[ ] a', '[x] b', '[X] c']);
	});

	it('counts words, not marks and addresses', () => {
		expect(writtenWordCount("- [ ] **Don't** pay 1,250.50 [twice](https://a.example/b)")).toBe(4);
		expect(writtenWordCount('')).toBe(0);
	});
});

describe('find and replace', () => {
	it('finds signs as they are, in any case', () => {
		expect(placesOf('a.b A.B axb', 'a.b')).toEqual([
			[0, 3],
			[4, 7],
		]);
		expect(placesOf('x - / y', '- /')).toHaveLength(1);
		expect(placesOf('abc', '')).toEqual([]);
	});

	it('replaces all as one change, also with signs that mean something elsewhere', () => {
		const text = 'one two one';
		const change = replacedAll(text, 'ONE', '$&');
		expect(change && applied(text, change)).toBe('$& two $&');
		expect(replacedAll(text, 'three', '')).toBeNull();
	});
});
