import { describe, expect, it } from 'vitest';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { classStage } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { drawStage, pictureSvg, stageFrame, stageMarkup } from './product-browser-picture.ts';

const grey = () => [0.5, 0.5, 0.5] as const;

describe('a state drawn away from the website', () => {
	it('is the website stage: same layout, same paths', () => {
		const state = { classId: 'heat-pump/air-to-water' };
		const drawn = drawStage(state, 'wide', 960);
		const view = classView(HEAT_PUMP_CLASSES, state.classId);
		if (!view) throw new Error('no view');
		const website = classStage(view, glyphLibrary(HEAT_PUMP_GLYPHS), 'wide', { pixels: 960 });
		expect(drawn.paths).toEqual(svgPaths(layoutPose(website.layout)));
	});

	it('token markup names design tokens and nothing else for colour', () => {
		const markup = stageMarkup(drawStage({ classId: 'heat-pump' }, 'narrow', 400));
		expect(markup).toContain('var(--glyph-casing)');
		expect(markup).not.toMatch(/#[0-9a-f]{6}|rgb\(|oklch\(/i);
	});

	it('a standalone picture resolves every colour and labels the classes', () => {
		const svg = pictureSvg({ classId: 'heat-pump/air-to-water/split' }, grey);
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(svg).not.toContain('var(');
		expect(svg).not.toContain('color-mix');
		expect(svg).toContain('>Outdoor Unit<');
		expect(svg).toContain('>Split<');
		expect(svg).toContain('&amp;');
	});

	it('every state draws', () => {
		for (const productClass of HEAT_PUMP_CLASSES) {
			expect(pictureSvg({ classId: productClass.id }, grey, 'dark')).toContain('<path');
		}
	});

	it('a transition frame starts at the old stage and ends at the new one', () => {
		const from = drawStage({ classId: 'heat-pump' }, 'wide', 960);
		const to = drawStage({ classId: 'heat-pump/air-to-water' }, 'wide', 960);
		expect(stageFrame(from, to, 1)).toBe(to);
		expect(stageFrame(from, to, 0).viewBox).toBe(from.viewBox);
		expect(stageFrame(from, to, 0.5).paths.length).toBeGreaterThan(0);
	});
});
