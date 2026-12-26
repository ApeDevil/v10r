import { describe, expect, it } from 'vitest';
import { CED_PERSPECTIVES, CED_SECTIONS } from '#lib/ced/sections.ts';
import { load } from './+page.server';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;

describe('the perspectives of /cost-efficiency', () => {
	it('draws each of the six in the build, in every language, with every earlier anchor kept', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			expect(data.perspectives.map((perspective) => perspective.id)).toEqual(CED_PERSPECTIVES.map((p) => p.id));
			const html =
				data.perspectives.map((perspective) => perspective.html + (perspective.after ?? '')).join('') + data.references;
			for (const perspective of data.perspectives) expect(perspective.html.length, perspective.id).toBeGreaterThan(400);
			expect(html, 'a hydration marker inside {@html} fails the page on the client').not.toContain('<!--');
			expect(html).not.toMatch(/undefined|NaN|\[object Object\]/);
			// lab and amplification are the page's own sections around the lazy parts
			for (const section of CED_SECTIONS.filter((s) => s.id !== 'lab' && s.id !== 'amplification'))
				expect(html, section.id).toContain(`id="${section.id}"`);
		}
	});

	it('gives every section to exactly one perspective, or to the references below them', () => {
		const held = CED_PERSPECTIVES.flatMap((perspective) => perspective.sections);
		expect(new Set(held).size).toBe(held.length);
		expect([...held, 'patterns', 'guidance'].sort()).toEqual(CED_SECTIONS.map((section) => section.id).sort());
	});

	it('labels its evidence and reads the incident from its source', () => {
		const evidence = page('en').perspectives.find((perspective) => perspective.id === 'evidence')?.html ?? '';
		expect(evidence).toContain('data-kind="observed"');
		expect(evidence).toContain('data-kind="local"');
		expect(evidence).toContain('$15.53');
	});

	it('shows what adopting projects reported back, labelled, with only a public source linked', () => {
		const evidence = page('en').perspectives.find((perspective) => perspective.id === 'evidence')?.html ?? '';
		expect(evidence).toContain('data-kind="adoption"');
		expect(evidence).toContain('bounded-work-coalescing');
		expect(evidence.match(/href="https:\/\/github\.com\/[^"]+\/pull\//g)?.length).toBe(1);
	});
});

describe('data movement and data computation on /cost-efficiency', () => {
	it('draws both lenses after the lab, with the measured view read against the ceilings', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const after = page(locale).perspectives.find((perspective) => perspective.id === 'tradeoffs')?.after ?? '';
			expect(after).toContain('id="movement"');
			for (const id of ['data-movement-efficiency', 'data-computation-efficiency']) expect(after).toContain(id);
			expect(after).not.toContain('data-kind="defect"');
			expect(after).not.toContain('opening the palette');
		}
	});

	it('places what the measurement found among the exposure modes', () => {
		const exposure = page('en').perspectives.find((perspective) => perspective.id === 'exposure')?.html ?? '';
		expect(exposure).toContain('Work per view');
	});
});

describe('resource entitlement and data meaning on /cost-efficiency', () => {
	it('draws who may spend what, the four questions and the program evidence in Contracts, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const contracts = page(locale).perspectives.find((perspective) => perspective.id === 'contracts')?.html ?? '';
			expect(contracts).toContain('id="entitlement"');
			for (const id of ['resource-entitlement', 'data-meaning-efficiency']) expect(contracts).toContain(id);
			for (const kind of ['open', 'bounded', 'refused', 'measured', 'estimated', 'unknown', 'tested', 'proposed'])
				expect(contracts, kind).toContain(`data-kind="${kind}"`);
			expect(contracts).toContain('public-reading');
		}
	});

	it('marks the changes running on the production domain and no longer says none is', () => {
		const contracts = page('en').perspectives.find((perspective) => perspective.id === 'contracts')?.html ?? '';
		expect(contracts).toContain('data-kind="deployed"');
		expect(contracts).not.toContain('None of these changes is deployed yet');
	});
});
