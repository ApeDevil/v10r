import { describe, expect, it } from 'vitest';
import { STAGE_PERSPECTIVES } from '#lib/ontology/atlas-layout.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { RELATIONSHIP_TYPES } from '#patterns/schema.ts';
import { REGISTRY } from '../registry';
import { anatomyPage } from './anatomy-view';
import { atlasLandmarks, atlasView } from './atlas-view';

const view = (query = '', options = {}) => atlasView(new URLSearchParams(query), options);
const graph = graphOf(REGISTRY);

describe('the Atlas view: one URL, one picture', () => {
	it('derives every count from the registry, never from a literal', () => {
		const { counts, atlas } = view();
		expect(counts.records).toBe(REGISTRY.patterns.length);
		expect(counts.groups).toBe(REGISTRY.groups.length);
		expect(counts.categories).toBe(REGISTRY.categories.length);
		expect(counts.relationships).toBe(atlas.relationships.length);
		expect(counts.freeStanding).toBe(atlas.records.filter((record) => record.freeStanding).length);
	});

	it('defaults to Strata, to the Plate on a phone, and to the remembered stage perspective over both', () => {
		expect(view().perspective).toBe('strata');
		expect(view('', { compact: true }).perspective).toBe('plate');
		expect(view('', { compact: true, remembered: 'wheel' }).perspective).toBe('wheel');
		expect(view('', { remembered: 'anatomy' }).perspective).toBe('strata');
		expect(view('', { remembered: 'nonsense' }).perspective).toBe('strata');
	});

	it('marks only a perspective the URL names as the reader’s choice', () => {
		expect(view('perspective=constellation')).toMatchObject({ perspective: 'constellation', chosen: true });
		expect(view('', { remembered: 'wheel' }).chosen).toBe(false);
		expect(view('perspective=bogus')).toMatchObject({ perspective: 'strata', chosen: false });
	});

	it('keeps the Atlas perspective apart from the Explorer perspective (`view`)', () => {
		expect(view('view=evidence').perspective).toBe('strata');
		expect(view('perspective=wheel&view=evidence').perspective).toBe('wheel');
	});

	it('changes nothing but the layout when the perspective changes', () => {
		const state = 'id=agentic-architecture&q=agent&kind=pattern&rel=composes';
		const pictures = STAGE_PERSPECTIVES.map((perspective) => view(`perspective=${perspective}&${state}`));
		for (const picture of pictures) {
			expect(picture.selected).toEqual(pictures[0].selected);
			expect(picture.matches).toEqual(pictures[0].matches);
			expect(picture.filters).toEqual(pictures[0].filters);
			expect(picture.relationshipTypes).toEqual(['composes']);
			expect(picture.atlas).toBe(pictures[0].atlas);
			expect(picture.layout?.perspective).toBe(picture.perspective);
		}
	});

	it('draws no stage for Anatomy and returns to the perspective the reader came from', () => {
		expect(view('perspective=anatomy')).toMatchObject({ layout: null, stage: 'strata' });
		expect(view('perspective=anatomy&from=wheel').stage).toBe('wheel');
		expect(view('perspective=anatomy', { remembered: 'plate' }).stage).toBe('plate');
	});

	it('gives the selection the relationships the graph holds and the chain the planner builds', () => {
		const { selected, atlas } = view('id=agentic-architecture');
		expect(selected?.outgoing.map((edge) => `${edge.type}:${edge.to}`).sort()).toEqual(
			graph
				.effectiveEdges('agentic-architecture')
				.map((edge) => `${edge.type}:${edge.to}`)
				.sort(),
		);
		expect(selected?.incoming).toEqual(atlas.relationships.filter((edge) => edge.to === 'agentic-architecture'));
		expect(selected?.chain.length).toBeGreaterThan(0);
	});

	it('reports an id no record has, and narrows only when asked', () => {
		expect(view('id=no-such-record')).toMatchObject({ selected: null, notFound: 'no-such-record' });
		expect(view().matches).toBeNull();
		const principles = view('kind=principle');
		expect(principles.matches).toEqual(REGISTRY.patterns.filter((p) => p.kind === 'principle').map((p) => p.id));
		expect(principles.matched).toBe(principles.matches?.length);
	});

	it('draws every relationship type unless the URL names some', () => {
		expect(view().relationshipTypes).toEqual([...RELATIONSHIP_TYPES]);
		expect(view('rel=references&rel=builds_on&rel=bogus').relationshipTypes).toEqual(['builds_on', 'references']);
	});
});

describe('Anatomy: one record opened', () => {
	const page = (id: string, query = '') => anatomyPage(id, new URLSearchParams(query));

	it('is null for an id no record has', () => {
		expect(page('no-such-record')).toBeNull();
	});

	it('nests exactly the effective composition, each record at one place', () => {
		for (const record of REGISTRY.patterns) {
			const anatomy = page(record.id)?.anatomy;
			expect(anatomy, record.id).toBeDefined();
			if (!anatomy) continue;
			const nested: string[] = [];
			const pointers: string[] = [];
			const walk = (whole: string, parts: typeof anatomy.parts) => {
				const held = graph
					.effectiveEdges(whole)
					.filter((edge) => edge.type === 'composes')
					.map((edge) => edge.to)
					.sort();
				expect(parts.map((part) => part.id).sort(), `${record.id} › ${whole}`).toEqual(held);
				for (const part of parts) {
					(part.pointer ? pointers : nested).push(part.id);
					if (part.pointer) expect(part.parts).toEqual([]);
					else walk(part.id, part.parts);
				}
			};
			walk(record.id, anatomy.parts);
			expect(new Set(nested).size, `${record.id}: one identity, one place`).toBe(nested.length);
			expect(nested.length).toBe(anatomy.partCount);
			for (const id of pointers) expect(nested).toContain(id);
		}
	});

	it('marks a constituent other wholes also contain as shared', () => {
		const shared = REGISTRY.patterns
			.flatMap((record) => page(record.id)?.anatomy.parts ?? [])
			.filter((part) => part.sharedWith.length > 0);
		expect(shared.length).toBeGreaterThan(0);
	});

	it('carries the Explorer perspective, the way back and the finder state', () => {
		const opened = page('agentic-architecture', 'view=evidence&from=constellation&q=agent&rel=composes');
		expect(opened?.reading.perspective).toBe('evidence');
		expect(opened?.reading.focus.perspectives?.evidence).toBeDefined();
		expect(opened?.stage).toBe('constellation');
		expect(opened?.narrowing).toMatchObject({ q: 'agent', rel: ['composes'] });
		expect(page('agentic-architecture')?.stage).toBe('strata');
		// No Explorer reading opens until the URL asks for one.
		expect(page('agentic-architecture')?.reading.perspective).toBeNull();
	});

	it('lays the ground out by hops and reaches the same records as the planner', () => {
		const opened = page('agentic-architecture');
		const ground = opened?.anatomy.ground ?? [];
		expect(ground.map((layer) => layer.hops)).toEqual([...ground.map((layer) => layer.hops)].sort((a, b) => a - b));
		expect(ground.flatMap((layer) => layer.records.map((step) => step.id)).sort()).toEqual(
			opened?.reading.focus.prerequisites.map((step) => step.id).sort(),
		);
	});
});

describe('the Atlas landmarks: where a first look starts', () => {
	it('are three connected records from three different groups, the best connected first', () => {
		const { landmarks, atlas } = view();
		expect(landmarks).toHaveLength(3);
		const records = landmarks.map((id) => atlas.records.find((record) => record.id === id));
		expect(records.every((record) => record && !record.freeStanding)).toBe(true);
		expect(new Set(records.map((record) => record?.group)).size).toBe(3);
		const degree = (id: string) =>
			atlas.relationships.filter((relationship) => relationship.from === id || relationship.to === id).length;
		expect(degree(landmarks[0])).toBe(Math.max(...atlas.records.map((record) => degree(record.id))));
	});

	it('are derived, so they are the same for every perspective and every narrowing', () => {
		expect(view('perspective=wheel&q=agent').landmarks).toEqual(view().landmarks);
		expect(atlasLandmarks(view().atlas, 2)).toEqual(view().landmarks.slice(0, 2));
	});
});
