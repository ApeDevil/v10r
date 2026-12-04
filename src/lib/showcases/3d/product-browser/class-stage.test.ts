import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { COMPACT_BELOW } from '#lib/glyphs/glyph-detail.ts';
import { layoutFrame, layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { GLYPH_FRAME, projectPoint } from '#lib/glyphs/isometric-projection.ts';
import {
	type ClassStage,
	classStage,
	NARROW_FROM,
	STAGE_COLUMNS,
	type StageBox,
	type StageWidth,
	WIDE_FROM,
} from './class-stage.ts';
import { classView } from './class-view.ts';
import { HEAT_PUMP_GLYPHS } from './heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES, parentClassId } from './heat-pump-taxonomy.ts';

const library = glyphLibrary(HEAT_PUMP_GLYPHS);
const WIDTHS = Object.keys(STAGE_COLUMNS) as StageWidth[];
const stageOf = (id: string, width: StageWidth): ClassStage => {
	const view = classView(HEAT_PUMP_CLASSES, id);
	if (!view) throw new Error(`no view for ${id}`);
	return classStage(view, library, width);
};
const addresses = ['', ...HEAT_PUMP_CLASSES.map((productClass) => productClass.id)];
const overlap = (a: StageBox, b: StageBox) =>
	a.left < b.left + b.width - 1e-6 &&
	b.left < a.left + a.width - 1e-6 &&
	a.top < b.top + b.height - 1e-6 &&
	b.top < a.top + a.height - 1e-6;

describe('classStage', () => {
	it('gives every class of every view a control inside the stage, none overlapping another', () => {
		for (const id of addresses)
			for (const width of WIDTHS) {
				const boxes = [...stageOf(id, width).trail.values(), ...stageOf(id, width).shown.values()];
				for (const box of boxes) {
					expect(box.left, `${id} ${width}`).toBeGreaterThanOrEqual(-1e-6);
					expect(box.top).toBeGreaterThanOrEqual(-1e-6);
					expect(box.left + box.width, `${id} ${width}`).toBeLessThanOrEqual(100 + 1e-6);
					expect(box.top + box.height).toBeLessThanOrEqual(100 + 1e-6);
				}
				for (const [index, box] of boxes.entries())
					for (const other of boxes.slice(index + 1)) expect(overlap(box, other), `${id} ${width}`).toBe(false);
			}
	});

	it('draws every solid inside the picture box it states', () => {
		for (const id of addresses)
			for (const width of WIDTHS) {
				const stage = stageOf(id, width);
				const [minX, minY, wide, high] = stage.box;
				for (const solid of layoutPose(stage.layout).solids) {
					const [x, y] = projectPoint(solid.at);
					expect(x, `${id} ${width} ${solid.key}`).toBeGreaterThan(minX);
					expect(x).toBeLessThan(minX + wide);
					expect(y, `${id} ${width} ${solid.key}`).toBeGreaterThan(minY);
					expect(y).toBeLessThan(minY + high);
				}
			}
	});

	it('wraps rows on a narrow stage instead of shrinking glyphs', () => {
		const [narrow, wide] = [stageOf('heat-pump', 'narrow'), stageOf('heat-pump', 'wide')];
		const scales = (stage: ClassStage) => stage.layout.items.map((item) => item.slot.scale);
		expect(scales(narrow)).toEqual(scales(wide));
		expect(narrow.box[3]).toBeGreaterThan(wide.box[3]);
	});

	it('gives an arrangement of units more room than a single unit', () => {
		const arrangement = HEAT_PUMP_CLASSES.find((productClass) => library.get(productClass.glyph)?.level === 'G3');
		const parent = arrangement && parentClassId(arrangement.id);
		if (!arrangement || parent === undefined) throw new Error('the reference hierarchy has an arrangement');
		const item = stageOf(parent, 'wide').layout.items.find((placed) => placed.key === arrangement.id);
		expect(item?.slot.scale).toBeGreaterThan(1);
		expect((item?.slot.scale ?? 0) * GLYPH_FRAME).toBeGreaterThan(GLYPH_FRAME);
	});

	it('hands the unfolded class over to exactly its trail slot: one item, one key, both views', () => {
		for (const productClass of HEAT_PUMP_CLASSES) {
			const after = stageOf(productClass.id, 'wide');
			if (!after.trail.has(productClass.id)) continue;
			const before = stageOf(parentClassId(productClass.id) ?? '', 'wide');
			expect(before.layout.items.some((item) => item.key === productClass.id)).toBe(true);
			const settled = layoutFrame(before.layout, after.layout, 1);
			expect(settled).toEqual(layoutPose(after.layout));
			for (const item of after.layout.items.filter((placed) => after.shown.has(placed.key)))
				expect(item.emerges?.from, item.key).toBe(productClass.id);
		}
	});
});

describe('classStage glyph boxes', () => {
	it('state for every glyph the square it is drawn in, the same glyphs at either width', () => {
		for (const id of addresses) {
			const [narrow, wide] = WIDTHS.map((width) => stageOf(id, width));
			expect([...narrow.glyphs.keys()]).toEqual([...wide.glyphs.keys()]);
			expect([...wide.glyphs.keys()]).toEqual(wide.layout.items.map((item) => item.key));
			// One picture per glyph serves both widths only if the widths pose it identically.
			for (const [index, item] of narrow.layout.items.entries())
				expect(item.pose).toEqual(wide.layout.items[index].pose);
			for (const stage of [narrow, wide])
				for (const box of stage.glyphs.values())
					expect((box.width / 100) * stage.box[2]).toBeCloseTo((box.height / 100) * stage.box[3], 9);
		}
	});

	it('stands two arrangements side by side on a narrow stage', () => {
		const narrow = stageOf('heat-pump/air-to-water', 'narrow');
		const tops = [...narrow.shown.values()].map((box) => Math.round(box.top));
		expect(new Set(tops).size).toBe(2);
	});

	it('gives each arrangement the row on a stage slimmer than any phone, and closes up a long trail', () => {
		const slim = stageOf('heat-pump/air-to-water', 'slim');
		expect(new Set([...slim.shown.values()].map((box) => Math.round(box.top))).size).toBe(slim.shown.size);
		const view = classView(HEAT_PUMP_CLASSES, 'heat-pump/air-to-water');
		if (!view) throw new Error('no view');
		const long = {
			...view,
			trail: [...view.trail, ...view.trail, ...view.trail].map((item, at) => ({ ...item, id: `${at}` })),
		};
		const boxes = [...classStage(long, library, 'narrow').trail.values()];
		expect(boxes.length).toBeGreaterThan(4);
		for (const box of boxes) expect(box.left + box.width).toBeLessThanOrEqual(100 + 1e-6);
	});

	it('states the widths its stages change at where the page stylesheet does', () => {
		const page = readFileSync(
			'src/routes/[[locale=locale]]/(public)/showcases/3d/product-browser/[...class]/+page.svelte',
			'utf8',
		);
		expect(page).toContain(`@media (max-width: ${NARROW_FROM - 0.02}px)`);
		expect(page).toContain(`@media (min-width: ${WIDE_FROM}px)`);
	});

	describe('detail by the size a glyph is shown at', () => {
		const view = classView(HEAT_PUMP_CLASSES, 'heat-pump/air-to-water');
		if (!view) throw new Error('no view');
		const detailed = (pose: { solids: readonly { detail?: true }[] }) => pose.solids.some((solid) => solid.detail);
		const side = (stage: ClassStage, key: string, pixels: number) =>
			((stage.glyphs.get(key)?.width ?? 0) / 100) * pixels;

		it('draws a small ancestor compact and a large class in full on the same stage', () => {
			const stage = classStage(view, library, 'narrow', { pixels: 358 });
			const [ancestor, shown] = [stage.layout.items[0], stage.layout.items.at(-1)];
			expect(side(stage, ancestor.key, 358)).toBeLessThan(COMPACT_BELOW);
			expect(stage.details.get(ancestor.key)).toBe('compact');
			expect(detailed(ancestor.pose)).toBe(false);
			expect(stage.details.get(shown?.key ?? '')).toBe('full');
			expect(detailed(shown?.pose ?? { solids: [] })).toBe(true);
		});

		it('follows the size, not the place: an ancestor large enough is drawn in full', () => {
			const stage = classStage(view, library, 'narrow', { pixels: 900 });
			expect(side(stage, stage.layout.items[0].key, 900)).toBeGreaterThanOrEqual(COMPACT_BELOW);
			expect(stage.details.get(stage.layout.items[0].key)).toBe('full');
		});

		it('keeps what a glyph is drawn with when its size is only just past the threshold', () => {
			const key = view.trail[0].id;
			// The width at which that ancestor is exactly at the threshold, then a little and a lot below it.
			const full = classStage(view, library, 'narrow', { pixels: 900 });
			const edge = COMPACT_BELOW / ((full.glyphs.get(key)?.width ?? 1) / 100);
			const held = new Map([[key, 'full' as const]]);
			expect(classStage(view, library, 'narrow', { pixels: edge * 0.98 }).details.get(key)).toBe('compact');
			expect(classStage(view, library, 'narrow', { pixels: edge * 0.98, held }).details.get(key)).toBe('full');
			expect(classStage(view, library, 'narrow', { pixels: edge * 0.8, held }).details.get(key)).toBe('compact');
		});

		it('leaves every glyph whole when the size is not known, for the stylesheet to decide', () => {
			const stage = stageOf('heat-pump/air-to-water', 'narrow');
			expect(stage.details.size).toBe(0);
			expect(stage.layout.items.every((item) => detailed(item.pose))).toBe(true);
		});

		it('is the threshold the page stylesheet hides detail below without a script', () => {
			const page = readFileSync(
				'src/routes/[[locale=locale]]/(public)/showcases/3d/product-browser/[...class]/+page.svelte',
				'utf8',
			);
			expect(page).toContain(`@container (width < ${COMPACT_BELOW}px)`);
		});
	});
});
