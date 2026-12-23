import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as m from '#lib/paraglide/messages.js';
import { load } from './+page.server';
import { EXPRESSION_EXAMPLES } from './expression-examples';
import { GARDEN_PERSPECTIVES } from './perspectives';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;

describe('the perspectives of /code-garden', () => {
	it('draws each of the six in the build, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			expect(data.perspectives.map((perspective) => perspective.id)).toEqual(GARDEN_PERSPECTIVES.map((p) => p.id));
			for (const perspective of data.perspectives) {
				expect(perspective.html.length, perspective.id).toBeGreaterThan(400);
				expect(perspective.html, perspective.id).not.toMatch(/undefined|NaN|\[object Object\]/);
			}
			if (locale === 'en') expect(data.credo).toMatch(/^Human intention guides growth/);
			else expect(data.credo).toBe(m.garden_credo({}, { locale }));
			expect(data.further.length).toBeGreaterThanOrEqual(2);
		}
	});

	it('links its sibling disciplines and the canonical doctrine in the locale being built', () => {
		const philosophy = page('de').perspectives.find((perspective) => perspective.id === 'philosophy')?.html ?? '';
		expect(philosophy).toContain('href="/de/ontology"');
		expect(philosophy).toContain('href="/de/ced"');
		expect(philosophy).toContain('href="/de/docs/foundation/self-expressive-project"');
	});

	it('tells gates from review questions, and measured figures from reported ones', () => {
		const health = page('en').perspectives.find((perspective) => perspective.id === 'health')?.html ?? '';
		expect(health).toContain('data-kind="gate"');
		expect(health).toContain('data-kind="review"');
		expect(health).toContain('data-kind="measured"');
		expect(health).toContain('data-kind="reported"');
	});

	it('quotes only code this repository still has, and labels the rest illustrative', () => {
		expect(EXPRESSION_EXAMPLES.some((example) => example.provenance === 'repository')).toBe(true);
		for (const example of EXPRESSION_EXAMPLES) {
			expect(example.excerpts.length > 0, example.id).toBe(example.provenance === 'repository');
			for (const excerpt of example.excerpts) {
				const source = readFileSync(excerpt.path, 'utf8');
				for (const line of excerpt.lines) expect(source, `${excerpt.path}: ${line}`).toContain(line);
				expect(example.after).toContain(excerpt.path);
			}
		}
	});
});
