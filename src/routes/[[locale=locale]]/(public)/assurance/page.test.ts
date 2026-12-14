import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { assuranceDoctrine } from '#lib/server/docs/assurance-doctrine.ts';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { verificationOf } from '#patterns/schema.ts';
import { teachingFigures } from './_perspectives/teaching-figures';
import { load } from './+page.server';
import Page from './+page.svelte';
import { ASSURANCE_PERSPECTIVES } from './perspectives';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;
const perspective = (data: Loaded, id: string) => data.perspectives.find((entry) => entry.id === id)?.html ?? '';

describe('the /assurance page', () => {
	it('draws the five perspectives in the build, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			expect(data.perspectives.map((entry) => entry.id)).toEqual(ASSURANCE_PERSPECTIVES.map((entry) => entry.id));
			const html = render(Page, { props: { data: { ...data, locale } as never } }).body;
			expect(html, locale).not.toMatch(/undefined|NaN|\[object Object\]|assurance_[a-z_]+/);
			for (const entry of data.perspectives) {
				expect(html).toContain(`id="${entry.id}"`);
				expect(entry.html.length, entry.id).toBeGreaterThan(800);
			}
			expect(data.credo).toMatch(/^Say what is claimed\./);
			expect(data.further.length).toBeGreaterThanOrEqual(3);
		}
	});

	it('labels every piece of evidence verification, validation or both, in the reader’s language', () => {
		const evidence = perspective(page('de'), 'evidence');
		for (const kind of ['verification', 'validation', 'both']) expect(evidence).toContain(`data-kind="${kind}"`);
		expect(evidence).toContain('>Verifikation</span>');
	});

	it('shows the records with the maturity the registry derives, linked in the locale being built', () => {
		const evidence = perspective(page('ru'), 'evidence');
		expect(evidence).toContain('href="/ru/ontology/software-assurance"');
		expect(evidence).toContain('href="/ru/ontology/formal-verification"');
		expect(evidence).not.toMatch(/data-kind="maturity"[^>]*>proven</);
	});

	it('offers narration on the explanatory sections and none on tables, captions or the formula', () => {
		const data = page('en');
		const narrated = data.perspectives.flatMap((entry) =>
			[...entry.html.matchAll(/data-read-aloud="([^"]+)"/g)].map((match) => match[1]),
		);
		for (const entry of data.perspectives) expect(narrated, entry.id).toContain(entry.id);
		for (const heading of [
			'what-heading',
			'limits-heading',
			'maturity-heading',
			'invariant-heading',
			'risk-heading',
			'guide-heading',
			'residual-heading',
			'bypass-heading',
			'formal-heading',
			'lean-heading',
		])
			expect(narrated).toContain(heading);
		for (const heading of ['pyramid-heading']) expect(narrated).toContain(heading);
		for (const figure of ['vmodel', 'strategy', 'gsn'])
			expect(data.perspectives.map((entry) => entry.html).join('')).toMatch(
				new RegExp(`<div class="${figure}" data-read-aloud-skip`),
			);
		for (const heading of ['evidence-heading', 'factors-heading', 'parts-heading', 'alternatives-heading'])
			expect(narrated).not.toContain(heading);
		expect(perspective(data, 'invariant')).toMatch(/<figure class="plate" data-read-aloud-skip/);
		expect(data.narrationTemplate).toContain('data-read-aloud-template');
	});

	it('leads Distinctions with a V that pairs user needs with validation and every other level with verification', () => {
		const distinctions = perspective(page('de'), 'distinctions');
		expect(distinctions.indexOf('id="v-model"')).toBeLessThan(distinctions.indexOf('id="terms-heading"'));
		const figures = teachingFigures(assuranceDoctrine(), REGISTRY);
		expect(figures.vModel.map((row) => [row.level, row.check, row.relation])).toEqual([
			['needs', 'acceptance', 'validates'],
			['requirements', 'system', 'verifies'],
			['design', 'integration', 'verifies'],
			['detail', 'unit', 'verifies'],
		]);
		expect(distinctions).toContain('validiert durch');
		expect(distinctions).toContain('Iterativ');
	});

	it('places every piece of evidence the doctrine lists once in the V and once in or beside the pyramid', () => {
		const doctrine = assuranceDoctrine();
		const figures = teachingFigures(doctrine, REGISTRY);
		const names = doctrine.evidence.map((row) => row.evidence).sort();
		expect(figures.vModel.flatMap((row) => row.evidence.map((entry) => entry.evidence)).sort()).toEqual(names);
		expect(
			[...figures.pyramid.flatMap((band) => band.evidence), ...figures.alwaysOn].map((entry) => entry.evidence).sort(),
		).toEqual(names);
		expect(() =>
			teachingFigures(
				{ ...doctrine, evidence: doctrine.evidence.filter((row) => row.evidence !== 'Type check') },
				REGISTRY,
			),
		).toThrow(/Type check/);
	});

	it('leads Evidence with the pyramid, the claim tree and the traceability matrix, and keeps maturity and the evidence table', () => {
		const evidence = perspective(page('ru'), 'evidence');
		const order = ['id="pyramid"', 'id="claims"', 'id="trace"', 'id="maturity-heading"'].map((id) =>
			evidence.indexOf(id),
		);
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(evidence).toContain(
			'<p id="evidence-heading"><a href="/ru/docs/foundation/software-assurance#evidence-in-velociraptor">',
		);
		expect(evidence).toContain('Относительная форма, а не измеренные количества');
	});

	it('traces each claim with the status the projection derives, never more', () => {
		const { trace, claimTree } = teachingFigures(assuranceDoctrine(), REGISTRY);
		const owners = new Set(trace.rows.map((row) => row.claim.split('#')[0]));
		expect([...owners]).toEqual(['software-assurance', 'formal-verification']);
		for (const row of trace.rows)
			for (const cell of row.cells) {
				const derived = verificationOf(REGISTRY, cell.record)?.invariants.find(
					(entry) => entry.invariant === row.claim,
				);
				if (!derived) expect(cell.status, `${row.claim} @ ${cell.record}`).toBe('na');
				else if (derived.status !== 'verified') expect(cell.status).not.toBe('verified');
				else expect(cell.status).toBe('verified');
			}
		const inherited = trace.rows[0].cells.find((cell) => cell.record === 'risk-proportionate-assurance');
		expect(inherited?.inherited).toBe(true);
		expect(claimTree.claims.map((claim) => claim.key)).toEqual(
			REGISTRY.patterns.find((record) => record.id === 'software-assurance')?.invariants.map((entry) => entry.key),
		);
		expect(trace.library?.failing).toBe(REGISTRY.verification?.summary.invariants.failing);
	});

	it('reads every status as unknown when the projection belongs to another registry', () => {
		const { verification: _dropped, ...refused } = REGISTRY;
		const figures = teachingFigures(assuranceDoctrine(), refused);
		expect(new Set(figures.trace.rows.flatMap((row) => row.cells.map((cell) => cell.status)))).toEqual(
			new Set(['unknown']),
		);
		expect(figures.claimTree.claims.every((claim) => claim.status === 'unknown')).toBe(true);
		expect(figures.trace.library).toBeNull();
	});
});
