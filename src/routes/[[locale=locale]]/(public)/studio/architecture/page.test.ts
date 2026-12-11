import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { load } from './+page.server';
import Page from './+page.svelte';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;

describe('Fit at scale on the Studio overview', () => {
	it('draws every illustrative mix across the six reference architectures in the build, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const html = page(locale).fitAtScale;
			expect(html, locale).not.toMatch(/undefined|NaN|\[object Object\]|studio_fit_|scale_[a-z_]+/);
			for (const id of ['quiet-site', 'growing-audience', 'launch-spike']) expect(html).toContain(`id="fit-${id}"`);
			expect(html.match(/<tr/g)?.length, locale).toBe(3 * 7);
		}
	});

	it('names what binds first with its evidence kind and the moves in both directions, never a user count', () => {
		const html = page('en').fitAtScale;
		expect(html).toContain('Neon Free compute');
		expect(html).toContain('modelled');
		expect(html).toContain('expands');
		expect(html).toContain('simplifies');
		expect(html).not.toMatch(/max(imum)? users/i);
	});

	it('places the section on the overview page', () => {
		const data = page('en');
		const html = render(Page, { props: { data: { ...data, locale: 'en' } as never } }).body;
		expect(html).toContain('id="fit-at-scale"');
		expect(html).toContain('href="/scalability#lab"');
	});
});
