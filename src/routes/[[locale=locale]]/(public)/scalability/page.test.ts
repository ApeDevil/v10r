import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { load } from './+page.server';
import Page from './+page.svelte';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;

describe('the /scalability page', () => {
	it('draws the spectrum, the laboratory and the six perspectives in the build, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			expect(data.perspectives.map((perspective) => perspective.id)).toEqual([
				'demand',
				'flow',
				'capacity',
				'economics',
				'resilience',
				'evolution',
			]);
			const html = render(Page, { props: { data: { ...data, locale } as never } }).body;
			expect(html.length, locale).toBeGreaterThan(20_000);
			expect(html, locale).not.toMatch(/undefined|NaN|\[object Object\]|scale_[a-z_]+/);
			for (const perspective of data.perspectives) expect(html).toContain(`id="${perspective.id}"`);
			expect(data.spectrum.match(/data-arch=/g)?.length).toBe(6);
		}
	});

	it('marks current Velociraptor as the one measured reference and every other profile illustrative', () => {
		const { spectrum } = page('en');
		expect(spectrum.match(/data-current="true"/g)?.length).toBe(1);
		expect(spectrum.match(/Illustrative profile/g)?.length).toBe(5);
	});

	it('computes the first picture with the same call the browser makes, and names what binds first', () => {
		const { reading, setting } = page('en');
		expect(reading.setting).toEqual(setting);
		expect(reading.evaluation?.architecture).toBe('v10r-hybrid');
		expect(reading.evaluation?.capacity.bottleneck?.resource).toBe('neon-free-compute');
		expect(reading.mitigations.map((row) => row.id)).toEqual([
			'configured',
			'remove-work',
			'cache',
			'vertical-scaling',
			'horizontal-scaling',
		]);
		expect(reading.alternatives).toHaveLength(6);
	});

	it('says the doctrine and the credo in the language of the page', () => {
		expect(page('en').slots.lead).toContain('Name the demand.');
		expect(page('en').doctrineHtml).toContain('<strong>Name the workload before the architecture.</strong>');
		const { doctrineHtml, slots } = page('de');
		expect(slots.lead).toContain('Benenne die Nachfrage.');
		expect(doctrineHtml).toContain('<strong>Zuerst die Last benennen, dann die Architektur.</strong>');
	});

	it('shows an evidence kind beside the numbers, and never a user count', () => {
		const html = render(Page, { props: { data: { ...page('en'), locale: 'en' } as never } }).body;
		for (const kind of ['modelled', 'documented', 'observed']) expect(html).toContain(`data-kind="${kind}"`);
		expect(html).not.toMatch(/max(imum)? users/i);
	});
});
