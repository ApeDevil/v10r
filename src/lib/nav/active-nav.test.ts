import { describe, expect, it } from 'vitest';
import { activeNavHref, navItems } from './index';

describe('activeNavHref', () => {
	it.each([
		['/', '/'],
		['/docs', '/docs'],
		['/docs/stack/core', '/docs'],
		['/docs/pattern-library', '/docs/pattern-library'],
		['/docs/pattern-library/toasts', '/docs/pattern-library'],
		['/ontology', '/foundation'],
		['/showcases/forms', '/showcases'],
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
			'/docs',
		]);
	});
});
