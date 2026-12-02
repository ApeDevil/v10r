import { describe, expect, it } from 'vitest';
import { createSelection } from './selection.svelte';

describe('createSelection', () => {
	it('toggles keys and reports size and order', () => {
		const s = createSelection<string>();
		s.toggle('b');
		s.toggle('a');
		expect(s.size).toBe(2);
		expect(s.keys).toEqual(['b', 'a']);
		s.toggle('b');
		expect(s.has('b')).toBe(false);
		expect(s.keys).toEqual(['a']);
	});

	it('answers all and some for a scope, not for the whole set', () => {
		const s = createSelection(['a', 'b']);
		expect(s.allOf(['a', 'b'])).toBe(true);
		expect(s.someOf(['a', 'b'])).toBe(false);
		expect(s.allOf(['a', 'c'])).toBe(false);
		expect(s.someOf(['a', 'c'])).toBe(true);
		expect(s.allOf([])).toBe(false);
		expect(s.someOf(['x'])).toBe(false);
	});

	it('toggleAll selects an untouched scope and clears a touched one, leaving other keys', () => {
		const s = createSelection(['z']);
		s.toggleAll(['a', 'b']);
		expect(s.keys).toEqual(['z', 'a', 'b']);
		s.toggle('a');
		s.toggleAll(['a', 'b']);
		expect(s.keys).toEqual(['z']);
	});

	it('retain drops keys whose records are gone, so details never show a vanished record', () => {
		const s = createSelection(['a', 'b', 'c']);
		s.retain(['a', 'c', 'd']);
		expect(s.keys).toEqual(['a', 'c']);
		s.clear();
		expect(s.size).toBe(0);
	});
});
