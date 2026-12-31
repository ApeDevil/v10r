import { describe, expect, it } from 'vitest';
import { activeNavHref, navItems } from './index';

describe('activeNavHref', () => {
	it.each([
		['/', '/'],
		['/docs/stack/core', '/docs/pattern-library'],
		['/docs/system-abstraction', '/docs/pattern-library'],
		['/docs/pattern-library', '/docs/pattern-library'],
		['/docs/pattern-library/toasts', '/docs/pattern-library'],
		['/ontology', '/foundation'],
		['/showcases/forms', '/showcases'],
		['/trends/2026-12-30', '/trends'],
		['/blog', undefined],
	])('%s belongs to %s', (path, href) => {
		expect(activeNavHref(path)).toBe(href);
	});

	it('keeps the menu at the seven rows a phone shows without scrolling', () => {
		expect(navItems.map((item) => item.href)).toEqual([
			'/',
			'/docs/pattern-library',
			'/showcases',
			'/foundation',
			'/workflows',
			'/studio',
			'/trends',
		]);
	});
});
