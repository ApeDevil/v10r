import { describe, expect, it } from 'vitest';
import { changeOf, partOf, readable } from './screen-text.ts';
import { tribeForScouts } from './tribe/tribe.ts';

describe('what a scout reads', () => {
	it('leaves out addresses and empty parts, which nobody sees', () => {
		const tree = ['- link "Home":', '  - /url: /', '- alert', '- status: Saved'].join('\n');
		expect(readable(tree)).toBe('- link "Home":\n- status: Saved');
	});

	it('says that a long screen has more parts, and shows each line once', () => {
		const lines = Array.from({ length: 400 }, (_, index) => `- paragraph: line ${index} ${'x'.repeat(20)}`);
		const first = partOf(lines.join('\n'));
		const parts = Number(/^Part 1 of (\d+)/.exec(first)?.[1]);
		expect(parts).toBeGreaterThan(1);
		const shown = Array.from({ length: parts }, (_, index) =>
			partOf(lines.join('\n'), index + 1)
				.split('\n')
				.slice(1),
		);
		expect(shown.flat()).toEqual(lines);
	});

	it('tells only what an action changed', () => {
		const before = ['a', 'b', 'c', 'd', 'e', 'Members: 1', 'f'].join('\n');
		const after = before.replace('Members: 1', 'Members: 2');
		expect(changeOf(before, after)).toBe('New on the screen:\nMembers: 2\nGone from the screen:\nMembers: 1');
		expect(changeOf(before, before)).toBe('Nothing on the screen changed.');
	});

	it('hears of a second line with the same words', () => {
		const before = ['a', 'b', 'c', 'soup'].join('\n');
		expect(changeOf(before, `${before}\nsoup`)).toBe('New on the screen:\nsoup');
	});
});

describe('the roles of the tribe', () => {
	it('have names of their own and never tell the way', () => {
		const names = tribeForScouts.roles.map(({ name }) => name);
		expect(new Set(names).size).toBe(names.length);
		for (const { goal } of tribeForScouts.roles) expect(goal).not.toMatch(/button|click|press|dialog/i);
	});
});
