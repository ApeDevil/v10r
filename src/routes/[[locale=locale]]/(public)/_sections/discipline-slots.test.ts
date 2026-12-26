import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { load as loadAssurance } from '../assurance/+page.server';
import Assurance from '../assurance/+page.svelte';
import { load as loadGarden } from '../code-garden/+page.server';
import CodeGarden from '../code-garden/+page.svelte';
import { load as loadCed } from '../cost-efficiency/+page.server';
import Ced from '../cost-efficiency/+page.svelte';
import { costEquation } from '../cost-efficiency/cost-equation';
import { load as loadScalability } from '../scalability/+page.server';
import Scalability from '../scalability/+page.svelte';

const PAGES = {
	'code-garden': { load: loadGarden, Page: CodeGarden },
	ced: { load: loadCed, Page: Ced },
	scalability: { load: loadScalability, Page: Scalability },
	assurance: { load: loadAssurance, Page: Assurance },
};

describe('the lead of a discipline page', () => {
	it.each(
		Object.entries(PAGES).flatMap(([name, page]) => locales.map((locale) => ({ name, locale, ...page }))),
	)('$name in $locale: picture, credo and a walk of three to five steps come before the depth', ({
		load,
		Page,
		locale,
	}) => {
		const data = { ...(load({ locals: { locale } } as never) as object), locale };
		const html = render(Page as Component<{ data: unknown }>, { props: { data } }).body;
		const lead = html.slice(html.indexOf('id="discipline-lead"'), html.indexOf('data-perspective'));
		expect(lead.indexOf('class="lead-picture"')).toBeGreaterThan(0);
		expect(lead.indexOf('<figcaption')).toBeGreaterThan(lead.indexOf('class="lead-picture"'));
		expect(lead).not.toMatch(/undefined|NaN|\[object Object\]/);
		const walk = lead.slice(lead.indexOf('class="lead-walk"'), lead.indexOf('class="lead-deeper"'));
		const steps = [...walk.matchAll(/<li><a href="#([^"]+)"/g)].map((match) => match[1]);
		expect(steps.length).toBeGreaterThanOrEqual(3);
		expect(steps.length).toBeLessThanOrEqual(5);
		for (const [, id] of lead.matchAll(/href="#([^"]+)"/g)) expect(html, id).toContain(`id="${id}"`);
	});

	it('places each of the seven questions once in the cost equation, and refuses a renamed one', () => {
		const discipline = costDiscipline();
		const { terms, proof } = costEquation(discipline, 'en');
		const placed = [...terms.flatMap((term) => term.questions), proof].map((question) => question.position);
		expect(placed.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
		const renamed = {
			...discipline,
			steps: discipline.steps.map((step) => ({
				...step,
				questions: step.questions.map((question) => ({ ...question, name: `${question.name}?` })),
			})),
		};
		expect(() => costEquation(renamed, 'en')).toThrow('no longer one of the seven questions');
	});
});
