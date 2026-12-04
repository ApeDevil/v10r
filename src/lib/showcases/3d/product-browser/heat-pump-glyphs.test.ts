import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { GLYPH_TRANSFER_BUDGET } from '#lib/glyphs/glyph-budget.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { atDetail } from '#lib/glyphs/glyph-detail.ts';
import { poseOf, resolveGlyph } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphLayout, glyphCorrespondence, layoutFrame, type UnfoldStages } from '#lib/glyphs/glyph-transition.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { paintOrder } from '#lib/glyphs/isometric-projection.ts';
import { glyphSvgMarkup } from '#lib/server/showcases/product-browser/index.ts';
import { classStage } from './class-stage.ts';
import { classView } from './class-view.ts';
import { HEAT_PUMP_GLYPHS } from './heat-pump-glyphs.ts';
import { childClasses, HEAT_PUMP_CLASSES, parentClassId } from './heat-pump-taxonomy.ts';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);
const gzipBytes = (text: string) => gzipSync(text, { level: 9 }).byteLength;

/** A glyph's geometry with its tones left out: what remains of it in grayscale. */
const silhouette = (glyph: string) =>
	poseOf(library, glyph)
		.solids.map((solid) => [solid.shape, solid.axis, ...solid.extent, ...solid.at].join(' '))
		.sort()
		.join('|');

const parents = HEAT_PUMP_CLASSES.filter((productClass) => childClasses(HEAT_PUMP_CLASSES, productClass.id).length > 0);

/** The browser's own two stages around unfolding a class: the view it is shown in, and its view. */
function unfolding(parentId: string): [GlyphLayout, GlyphLayout] {
	const [before, after] = [parentClassId(parentId) ?? '', parentId].map((id) => {
		const view = classView(HEAT_PUMP_CLASSES, id);
		if (!view) throw new Error(`no view for ${id}`);
		return classStage(view, library, 'wide').layout;
	});
	return [before, after];
}

/** Frames out of 101 in which some pair of solids has no paint order, and the worst frame's count. */
function unorderedOver([before, after]: [GlyphLayout, GlyphLayout], stages?: UnfoldStages) {
	let frames = 0;
	let worst = 0;
	for (let step = 0; step <= 100; step++) {
		const { unordered } = paintOrder(layoutFrame(before, after, step / 100, stages));
		if (unordered > 0) frames++;
		worst = Math.max(worst, unordered);
	}
	return { frames, worst };
}

describe('heat pump glyphs', () => {
	it('pass glyph validation without a finding', () => {
		expect(validateGlyphs(HEAT_PUMP_GLYPHS)).toEqual([]);
	});

	it('each stay inside the transfer budget, definition and server-rendered SVG', () => {
		for (const definition of HEAT_PUMP_GLYPHS) {
			expect(gzipBytes(glyphSvgMarkup(poseOf(library, definition.id))), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.svgBytes,
			);
			expect(gzipBytes(JSON.stringify(definition)), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.definitionBytes,
			);
		}
	});

	it('have a paint order for every pair of solids at rest', () => {
		for (const definition of HEAT_PUMP_GLYPHS)
			expect(paintOrder(poseOf(library, definition.id)).unordered, definition.id).toBe(0);
	});

	it('keep the features a specialisation inherits under the ids its parent gave them', () => {
		for (const definition of HEAT_PUMP_GLYPHS) {
			if (!definition.from) continue;
			const inherited = new Set(resolveGlyph(library, definition.from).features.map((item) => item.id));
			const kept = resolveGlyph(library, definition.id).features.filter((item) => inherited.has(item.id));
			expect(kept.length, definition.id).toBeGreaterThan(0);
		}
	});
});

describe('connections that cross the wall or enter the ground', () => {
	const X = 0;
	/** Whether solids of one tone cover every point of the line from `from` to `to` along x at this height. */
	const continuous = (glyph: string, tone: string, y: number, from: number, to: number) => {
		const spans = poseOf(library, glyph)
			.solids.filter((solid) => solid.tone === tone && Math.abs(solid.at[1] - y) < solid.extent[1] / 2)
			.map((solid) => [solid.at[X] - solid.extent[X] / 2, solid.at[X] + solid.extent[X] / 2])
			.sort((a, b) => a[0] - b[0]);
		let reached = from;
		for (const [start, end] of spans) if (start <= reached + 1e-9) reached = Math.max(reached, end);
		return reached >= to - 1e-9;
	};

	it.each([
		['monobloc-with-indoor-unit', 'heating-flow', 0.1],
		['monobloc-with-indoor-unit', 'heating-return', 0.1],
		// Indoors this one ends in a plate on the wall's inner face, so the line is followed to that face.
		['outdoor-monobloc', 'heating-flow', 0.04],
		['split-system', 'refrigerant', 0.1],
	])('%s: the %s line is one line from outdoors through the wall', (glyph, tone, to) => {
		const crossing = poseOf(library, glyph).solids.find((solid) => solid.inside === 'wall' && solid.tone === tone);
		expect(crossing).toBeDefined();
		expect(continuous(glyph, tone, crossing?.at[1] ?? 0, -0.1, to)).toBe(true);
	});

	it.each(['ground-source', 'groundwater-source'])('%s: the source pipes do not stop at the ground', (glyph) => {
		const entries = poseOf(library, glyph).solids.filter((solid) => solid.inside === 'ground');
		expect(entries.map((solid) => solid.key).sort()).toEqual(['source-return/entry', 'source-supply/entry']);
	});

	it('never leaves out a functional solid or a crossing when a glyph is drawn compact', () => {
		for (const definition of HEAT_PUMP_GLYPHS) {
			const full = poseOf(library, definition.id);
			const compact = new Set(atDetail(full, 'compact').solids.map((solid) => solid.key));
			for (const solid of full.solids)
				if (solid.inside || solid.relevance === 'function')
					expect(compact.has(solid.key), `${definition.id} ${solid.key}`).toBe(true);
		}
	});

	it('keeps a crossing as relevant as the connection it belongs to', () => {
		for (const definition of HEAT_PUMP_GLYPHS)
			for (const solid of poseOf(library, definition.id).solids)
				if (solid.inside) expect(solid.relevance, `${definition.id} ${solid.key}`).toBe('function');
	});
});

describe('unfolding into a glyph that places a different unit', () => {
	it('carries the housing on into the first related unit instead of dissolving it', () => {
		const continues = glyphCorrespondence(library, 'air-source', 'indoor-monobloc');
		expect(continues('indoor/housing/shell')).toBe('housing/shell');
		const split = glyphCorrespondence(library, 'air-source', 'split-system');
		expect(split('outdoor/fan/hub')).toBe('fan/hub');
		expect(split('indoor/housing/shell')).toBe('indoor/housing/shell');
	});
});

describe('heat pump classes', () => {
	it('have unique ids, a parent that exists and a glyph that exists', () => {
		const ids = HEAT_PUMP_CLASSES.map((productClass) => productClass.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const productClass of HEAT_PUMP_CLASSES) {
			const parent = parentClassId(productClass.id);
			if (parent) expect(ids, productClass.id).toContain(parent);
			expect(library.has(productClass.glyph), productClass.id).toBe(true);
		}
	});

	it('say why whenever a depiction is not settled', () => {
		for (const productClass of HEAT_PUMP_CLASSES)
			if (productClass.depiction !== 'settled') expect(productClass.note, productClass.id).toBeTruthy();
	});

	it('tell settled siblings apart by geometry, never by colour alone', () => {
		for (const parent of parents) {
			const settled = childClasses(HEAT_PUMP_CLASSES, parent.id).filter((child) => child.depiction !== 'unresolved');
			const silhouettes = settled.map((child) => silhouette(child.glyph));
			expect(new Set(silhouettes).size, parent.id).toBe(silhouettes.length);
		}
	});
});

describe('unfolding a heat pump class', () => {
	it('ends on a frame with a paint order for every pair, for every parent class', () => {
		for (const parent of parents)
			expect(paintOrder(layoutFrame(...unfolding(parent.id), 1)).unordered, parent.id).toBe(0);
	});

	it('leaves no more frames without a full paint order in three stages than all at once', () => {
		const atOnce: UnfoldStages = { branch: [0, 1], distribute: [0, 1], specialise: [0, 1] };
		for (const parent of parents) {
			const plan = unfolding(parent.id);
			const [staged, linear] = [unorderedOver(plan), unorderedOver(plan, atOnce)];
			expect(staged.frames, parent.id).toBeLessThanOrEqual(linear.frames);
		}
	});
});
