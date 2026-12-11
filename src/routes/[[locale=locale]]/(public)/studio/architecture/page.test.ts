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

describe('Read aloud on the Studio overview', () => {
	const DRAWN = {
		principles: 'principles-title',
		costAtScale: 'cost-title',
		fitAtScale: 'fit-title',
		labs: 'labs-title',
	} as const;
	const controls = (html: string) => [...html.matchAll(/data-read-aloud="([^"]+)"/g)].map((match) => match[1]);

	it('offers one control beside the heading of each substantial drawn section, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			for (const [key, heading] of Object.entries(DRAWN)) {
				expect(controls(data[key as keyof typeof DRAWN]), `${locale} ${key}`).toEqual([heading]);
			}
		}
		expect(page('de').narrationTemplate).not.toBe(page('en').narrationTemplate);
	});

	it('places no control by hand: the sections inherit it from the narration policy', async () => {
		const sources = import.meta.glob('./_components/{Principles,CostAtScale,FitAtScale,EvidenceLabs}.svelte', {
			query: '?raw',
			import: 'default',
		});
		expect(Object.keys(sources)).toHaveLength(4);
		for (const source of Object.values(sources)) expect(await source()).not.toMatch(/data-read-aloud=|ReadAloud/);
	});

	it('leaves out numbers in closed records and keeps English text marked as English', () => {
		const data = page('de');
		expect(data.costAtScale.match(/<details[^>]*data-read-aloud-skip/g)?.length).toBeGreaterThan(1);
		expect(data.labs).toMatch(/<h3 lang="en">/);
	});

	it('places the template once and no control on the decision records', () => {
		const data = page('en');
		const html = render(Page, { props: { data: { ...data, locale: 'en' } as never } }).body;
		expect(html.match(/data-read-aloud-template/g)).toHaveLength(1);
		const decisions = html.slice(html.indexOf('id="decisions-title"'), html.indexOf('id="cost-at-scale"'));
		expect(controls(decisions)).toEqual([]);
		expect(controls(html)).toEqual(Object.values(DRAWN));
	});
});
