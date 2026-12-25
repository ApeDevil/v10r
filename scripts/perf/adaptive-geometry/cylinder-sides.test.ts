import { describe, expect, it } from 'vitest';
import type { PoseSolid } from '#lib/glyphs/glyph-pose.ts';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { bySize, heldBySize, sidesFor, TOLERANCE, withSides } from './cylinder-sides.ts';
import { outlineDistance, pictureOutline } from './outline-error.ts';
import { drawnBy, SCENE_NAMES, sceneOf, VIEWS, type ViewName } from './scenes.ts';

const MOMENTS = [0, 0.35, 0.7, 1];
const TURNS = [0, 0.5];
const cases = (Object.keys(VIEWS) as ViewName[]).flatMap((view) => SCENE_NAMES.map((scene) => ({ scene, view })));

const cylinder = (key: string, diameter: number): PoseSolid => ({
	key,
	feature: key,
	shape: 'cylinder',
	axis: 'y',
	extent: [diameter, 1, diameter],
	at: [0, 0, 0],
	tone: 'casing',
	relevance: 'subject',
});

describe('adaptive cylinder sides', () => {
	it('gives more sides to a larger cylinder and never more than the full geometry', () => {
		expect([1, 3, 6, 14, 26, 500].map((radius) => sidesFor(radius))).toEqual([4, 6, 8, 12, 16, 16]);
	});

	it.each(cases)('moves no outline of $scene on $view past the tolerance', ({ scene: name, view }) => {
		const scene = sceneOf(name, view);
		const draw = drawnBy('adaptive', scene);
		for (const moment of MOMENTS) {
			const full = scene.poseAt(moment);
			const drawn = draw(full);
			for (const [index, solid] of full.solids.entries()) {
				if (solid.shape !== 'cylinder') {
					expect(drawn.solids[index]).toBe(solid);
					continue;
				}
				for (const turn of TURNS) {
					const [own, other] = [solid, drawn.solids[index]].map((at) => pictureOutline(at, scene.pixelsPerCell, turn));
					expect(outlineDistance(own, other)).toBeLessThanOrEqual(TOLERANCE);
				}
			}
		}
	});

	it.each(cases)('draws every feature of $scene on $view that the full geometry draws', ({ scene: name, view }) => {
		const scene = sceneOf(name, view);
		const features = (arm: 'full' | 'adaptive', moment: number) =>
			new Set(svgPaths(drawnBy(arm, scene)(scene.poseAt(moment))).map((path) => path.feature));
		for (const moment of MOMENTS) expect(features('adaptive', moment)).toEqual(features('full', moment));
	});

	it('draws the product’s own paths when asked for all sides, so the trial compares geometry alone', () => {
		const scene = sceneOf('unfold', 'low-phone');
		for (const moment of MOMENTS) {
			const pose = scene.poseAt(moment);
			expect(svgPaths(drawnBy('full-as-prisms', scene)(pose))).toEqual(svgPaths(pose));
		}
	});

	it('lets a cylinder gain sides during a motion and never lose them', () => {
		const sides = heldBySize(100);
		const drawnSides = (diameter: number) =>
			withSides({ solids: [cylinder('pipe', diameter)] }, sides).solids[0].profile?.length;
		expect([0.04, 0.1, 0.04].map(drawnSides)).toEqual([6, 8, 8]);
		expect(withSides({ solids: [cylinder('pipe', 0.04)] }, bySize(100)).solids[0].profile).toHaveLength(6);
	});

	it('measures a known distance between two outlines', () => {
		const outline = (diameter: number) => pictureOutline({ ...cylinder('disc', diameter), shape: 'box' }, 100);
		expect(outlineDistance(outline(1), outline(1))).toBe(0);
		expect(outlineDistance(outline(1), outline(1.1))).toBeGreaterThan(4);
	});
});
