import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { GLYPH_TRANSFER_BUDGET } from '#lib/glyphs/glyph-budget.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf, resolveGlyph } from '#lib/glyphs/glyph-pose.ts';
import { glyphCorrespondence, type UnfoldPlan, type UnfoldStages, unfoldFrame } from '#lib/glyphs/glyph-transition.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { paintOrder, pictureOffset } from '#lib/glyphs/isometric-projection.ts';
import { GLYPH_VIEW_BOX, svgPaths } from '#lib/glyphs/svg-backend.ts';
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

function unfoldPlan(parentId: string): UnfoldPlan {
	const parent = HEAT_PUMP_CLASSES.find((productClass) => productClass.id === parentId);
	if (!parent) throw new Error(`no class ${parentId}`);
	const children = childClasses(HEAT_PUMP_CLASSES, parent.id);
	return {
		parent: { pose: poseOf(library, parent.glyph), slot: { origin: [0, 0, 0], scale: 1 } },
		children: children.map((child, index) => ({
			pose: poseOf(library, child.glyph),
			slot: { origin: pictureOffset((index - (children.length - 1) / 2) * 1.6, 0), scale: 1 },
			continues: glyphCorrespondence(library, parent.glyph, child.glyph),
		})),
	};
}

/** Frames out of 101 in which some pair of solids has no paint order, and the worst frame's count. */
function unorderedOver(plan: UnfoldPlan, stages?: UnfoldStages) {
	let frames = 0;
	let worst = 0;
	for (let step = 0; step <= 100; step++) {
		const { unordered } = paintOrder(unfoldFrame(plan, step / 100, stages));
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
			const paths = svgPaths(poseOf(library, definition.id))
				.map(
					(path) =>
						`<path d="${path.d}" data-feature="${path.feature}" style="fill: color-mix(in srgb, var(--glyph-${path.tone}) ${path.light}%, var(--glyph-shade));"></path>`,
				)
				.join('');
			expect(gzipBytes(`<svg viewBox="${GLYPH_VIEW_BOX}">${paths}</svg>`), definition.id).toBeLessThanOrEqual(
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
			expect(paintOrder(unfoldFrame(unfoldPlan(parent.id), 1)).unordered, parent.id).toBe(0);
	});

	it('leaves no more frames without a full paint order in three stages than all at once', () => {
		const atOnce: UnfoldStages = { branch: [0, 1], distribute: [0, 1], specialise: [0, 1] };
		for (const parent of parents) {
			const plan = unfoldPlan(parent.id);
			const [staged, linear] = [unorderedOver(plan), unorderedOver(plan, atOnce)];
			expect(staged.frames, parent.id).toBeLessThanOrEqual(linear.frames);
		}
	});
});
