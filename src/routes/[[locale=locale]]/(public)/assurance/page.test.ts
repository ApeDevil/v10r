import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import * as m from '#lib/paraglide/messages.js';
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
			if (locale === 'en') expect(data.credo).toMatch(/^Say what is claimed\./);
			else expect(data.credo).toBe(m.assurance_credo({}, { locale }));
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
		for (const entry of data.perspectives) expect(narrated, entry.id).not.toContain(entry.id);
		expect(data.wholeReading).toContain(`data-read-aloud="${data.perspectives[0].id}"`);
		expect(data.narrationTemplate).toContain('Read whole page');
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
		for (const heading of ['pyramid-heading', 'input-heading', 'proportion-heading', 'bowtie-heading'])
			expect(narrated).toContain(heading);
		for (const figure of ['vmodel', 'strategy', 'gsn', 'space-figure', 'proofmap', 'scroll'])
			expect(data.perspectives.map((entry) => entry.html).join('')).toMatch(
				new RegExp(`<div class="${figure}" data-read-aloud-skip`),
			);
		for (const heading of ['evidence-heading', 'factors-heading', 'alternatives-heading'])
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

	it('draws the invariant’s input space four ways, with the doctrine’s words and its sufficient choice', () => {
		const doctrine = assuranceDoctrine();
		const { inputSpace } = teachingFigures(doctrine, REGISTRY);
		expect(inputSpace.map((entry) => entry.mode)).toEqual(['examples', 'generated', 'exhaustive', 'proof']);
		expect(inputSpace.map((entry) => entry.row).sort((a, b) => a.evidence.localeCompare(b.evidence))).toEqual(
			[...doctrine.invariant.evidence].sort((a, b) => a.evidence.localeCompare(b.evidence)),
		);
		expect(inputSpace.filter((entry) => entry.sufficient).map((entry) => entry.mode)).toEqual(['exhaustive']);
		expect(doctrine.invariant.verdict[0]).toMatch(/^Here checking every page path the build emits is the least costly/);
		expect(doctrine.invariant.prose[1]).toMatch(/^The universal invariant says more/);
		expect(doctrine.invariant.prose[3]).toMatch(/^A proof of the invariant would be a proof about a model/);
		expect(() =>
			teachingFigures(
				{
					...doctrine,
					invariant: {
						...doctrine.invariant,
						evidence: doctrine.invariant.evidence.filter((row) => row.evidence !== 'A proof over a model'),
					},
				},
				REGISTRY,
			),
		).toThrow(/A proof over a model/);

		const invariant = perspective(page('de'), 'invariant');
		const order = ['id="invariant-heading"', 'read(write(p, l)) = p', 'id="input-space"', 'data-mode="proof"'].map(
			(mark) => invariant.indexOf(mark),
		);
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(invariant).toContain('Erschöpfend, begrenzte Domäne <span class="tag" data-kind="sufficient">');
		expect(invariant).toContain('Illustrativ, keine gemessene Abdeckung');
	});

	it('leads Formal with specification, model and proof, and keeps the link to code and validation apart', () => {
		const doctrine = assuranceDoctrine();
		const { proofMap } = teachingFigures(doctrine, REGISTRY);
		expect(proofMap.nodes.map((entry) => [entry.node, entry.step.number])).toEqual([
			['specification', 2],
			['model', 3],
			['proof', 4],
			['linkage', 5],
			['trusted', 6],
			['validation', 7],
		]);
		expect([proofMap.choose.number, proofMap.report.number]).toEqual([1, doctrine.formal.steps.length]);
		const parts = new Map(doctrine.formal.parts.map((row) => [row.part, row.goesWrong]));
		expect(proofMap.nodes.find((entry) => entry.node === 'linkage')?.goesWrong).toBe(
			parts.get('Implementation linkage'),
		);
		expect(proofMap.nodes.find((entry) => entry.node === 'model')?.goesWrong).toBeNull();
		expect(() =>
			teachingFigures(
				{
					...doctrine,
					formal: { ...doctrine.formal, steps: doctrine.formal.steps.filter((step) => step.lead !== 'Prove it.') },
				},
				REGISTRY,
			),
		).toThrow(/Prove it\./);

		const formal = perspective(page('ru'), 'formal');
		const zone = (name: string) => formal.slice(formal.indexOf(`data-zone="${name}"`));
		const model = zone('model').slice(0, zone('model').indexOf('class="pm-link"'));
		for (const node of ['specification', 'model', 'proof']) expect(model).toContain(`data-node="${node}"`);
		expect(model).not.toContain('data-node="linkage"');
		expect(zone('code')).toContain('data-node="validation"');
		expect(zone('code')).not.toContain('data-node="proof"');
		expect(formal.indexOf('id="proof-map"')).toBeLessThan(formal.indexOf('id="earns-heading"'));
		expect(formal).toContain('Модель: охват доказательства');
	});

	it('reads the four changes into risk factors, rungs above the floor and a stated residual risk, without a score', () => {
		const doctrine = assuranceDoctrine();
		const { proportion } = teachingFigures(doctrine, REGISTRY);
		expect(proportion.changes).toEqual(doctrine.risk.examples);
		for (const change of proportion.changes) expect(change.residual.length).toBeGreaterThan(20);
		expect(proportion.cost.factor).toBe('Cost of assurance');
		expect(proportion.factors.map((row) => row.factor)).not.toContain('Cost of assurance');
		expect(proportion.factors.every((row) => !row.raisedBy[0])).toBe(true);
		const marks = new Map(proportion.rungs.map((row) => [row.rung, row.marks]));
		for (const rung of ['Review and the type check', 'Validation in use'])
			expect(marks.get(rung)).toEqual(['floor', 'floor', 'floor', 'floor']);
		for (const rung of ['Property-based testing', 'Exhaustive checking of a bounded domain', 'Mathematical proof'])
			expect(marks.get(rung)).toEqual([null, null, null, null]);
		expect(marks.get('Example tests')).toEqual([null, 'added', 'added', null]);
		expect(() =>
			teachingFigures(
				{
					...doctrine,
					risk: { ...doctrine.risk, ladder: doctrine.risk.ladder.filter((row) => row.rung !== 'Example tests') },
				},
				REGISTRY,
			),
		).toThrow(/Example tests/);

		const risk = perspective(page('de'), 'risk');
		const order = [
			'id="risk-heading"',
			'id="proportion"',
			'id="bypass-heading"',
			'id="bow-tie"',
			'id="guide-heading"',
			'id="criticality"',
		].map((mark) => risk.indexOf(mark));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
		expect(risk).toContain('Restrisiko, ausgesprochen');
		expect(risk).toContain('data-side="event"');
		expect(risk).toContain('href="/de/docs/stack/cost-safety"');
		expect(risk).not.toMatch(/\bscore\s*[:=]|\d+\s*%/i);
		expect(risk).toContain('data-status="verified"');
		expect(risk).toContain('data-status="unknown"');
		expect(risk).toMatch(/nachgewiesen: \d+, eingeschaltet|nachgewiesen: \d+, ausgeliefert/);
	});
});
