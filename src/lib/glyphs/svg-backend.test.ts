import { describe, expect, it } from 'vitest';
import { classStage } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { box, cylinder, feature, type GlyphDefinition, type GlyphSolid, glyphLibrary } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
import { GLYPH_LOOK } from './glyph-look.ts';
import { poseOf, solidBounds } from './glyph-pose.ts';
import { blendPoses, layoutGlyphs, layoutGlyphsBetween, posedTogether } from './glyph-transition.ts';
import { endsBefore, facesCamera, pictureBox, picturesOverlap, projectPoint } from './isometric-projection.ts';
import { glyphsBackToFront, SVG_UNITS, svgPaths, svgPicture, svgPlacement } from './svg-backend.ts';

const pose = poseOf(
	glyphLibrary([
		{
			id: 'unit',
			level: 'G1',
			intent: 'solids whose corners fall on either side of the origin and of a whole unit',
			features: [
				feature('housing', 'housing', [box('shell', [0.4137, 0.0061, 0.3], [-0.013, 0.2071, 0.1], 'casing')]),
				feature('fan', 'fan', [cylinder('disc', 'z', 0.1234, 0.05, [0.2, -0.3, 0.0077], 'air')]),
			],
		},
	]),
	'unit',
);
const turned = { solids: pose.solids.map((solid) => ({ ...solid, yaw: { about: [0, 0] as const, angle: 0.3 } })) };

/** The corners a path's text leads to, walking its steps from its start. */
function cornersOf(outline: string): [number, number][] {
	const [start, ...steps] = outline.split('l').map((pair) => pair.split(' ').map(Number) as [number, number]);
	return steps.reduce<[number, number][]>(
		(corners, [dx, dy]) => {
			const [x, y] = corners[corners.length - 1];
			corners.push([x + dx, y + dy]);
			return corners;
		},
		[start],
	);
}

describe('svgPaths', () => {
	it('walks to every corner of the faces it draws, within half a tenth of a picture unit', () => {
		const written = svgPaths(pose)
			.flatMap((path) => path.d.split('z').filter(Boolean))
			.flatMap((outline) => cornersOf(outline.slice(1)));
		const corners = facesOf(pose, facesCamera).flatMap((face) =>
			face.points.map((point) => projectPoint(point).map((value) => value * SVG_UNITS)),
		);
		expect(written).toHaveLength(corners.length);
		for (const [x, y] of corners)
			expect(written.some(([wx, wy]) => Math.abs(wx - x) <= 0.05 + 1e-6 && Math.abs(wy - y) <= 0.05 + 1e-6)).toBe(true);
	});

	it('writes every number in its shortest form', () => {
		for (const { d } of svgPaths(pose))
			for (const number of d.match(/-?[\d.]+/g) ?? []) expect(number).toBe(String(Number(number)));
	});
});

describe('facesOf with a filter', () => {
	it('keeps exactly the faces whose normal passes, turned glyphs included', () => {
		for (const each of [pose, turned]) {
			const kept = facesOf(each, facesCamera);
			expect(kept).toEqual(facesOf(each).filter((face) => facesCamera(face.normal)));
			expect(kept.length).toBeLessThan(facesOf(each).length);
		}
	});
});

describe('path keys', () => {
	const shape = (id: string, solid: GlyphSolid): GlyphDefinition => ({
		id,
		level: 'G1',
		intent: 'one part on a housing',
		features: [
			feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
			feature('part', 'part', [solid]),
		],
	});
	const library = glyphLibrary([
		shape('behind', box('solid', [0.1, 0.1, 0.1], [-0.3, 0, 0], 'air')),
		shape('before', box('solid', [0.1, 0.1, 0.1], [0.3, 0, 0], 'air')),
		shape('round', cylinder('solid', 'y', 0.1, 0.1, [0.3, 0, 0], 'air')),
	]);
	const keysOf = (from: string, to: string, t: number) =>
		svgPaths(blendPoses(poseOf(library, from), poseOf(library, to), t)).map((path) => path.key);

	it('stay with their solid when the paint order changes', () => {
		const [start, end] = [keysOf('behind', 'before', 0), keysOf('behind', 'before', 1)];
		expect(end).not.toEqual(start);
		expect([...end].sort()).toEqual([...start].sort());
	});

	it('are unique while one shape turns into another', () => {
		const keys = keysOf('before', 'round', 0.5);
		expect(new Set(keys).size).toBe(keys.length);
		expect(keys.length).toBeGreaterThan(keysOf('before', 'round', 0).length);
	});
});

describe('a picture drawn again', () => {
	const stageOf = (id: string) => {
		const view = classView(HEAT_PUMP_CLASSES, id);
		if (!view) throw new Error(`no class ${id}`);
		return classStage(view, glyphLibrary(HEAT_PUMP_GLYPHS), 'narrow', { pixels: 360 }).layout;
	};
	const [from, to] = [stageOf('heat-pump'), stageOf('heat-pump/air-to-water')];
	const MOMENTS = Array.from({ length: 21 }, (_, index) => index / 20);

	it('gives a solid that did not change its paths back, and draws the rest anew', () => {
		const draw = svgPicture();
		const first = draw(pose);
		const [shell, disc] = pose.solids;
		const second = draw({ solids: [shell, { ...disc, at: [0.2, -0.2, 0.0077] }] });
		const of = (paths: typeof first, feature: string) => paths.filter((path) => path.feature === feature);
		expect(of(second, 'housing').every((path, index) => path === of(first, 'housing')[index])).toBe(true);
		expect(of(second, 'fan').some((path) => of(first, 'fan').includes(path))).toBe(false);
	});

	it('draws every solid anew in another look', () => {
		const draw = svgPicture();
		const first = draw(pose);
		const pale = {
			relevance: { ...GLYPH_LOOK.relevance, subject: { opacity: 0.5, wash: 0, contrast: 1 } },
			contextTones: {},
		};
		expect(draw(pose, pale)).toEqual(svgPaths(pose, pale));
		expect(draw(pose)).toEqual(first);
	});

	it('says the same at every moment of an unfold as a picture drawn from nothing', () => {
		const draw = svgPicture();
		for (const t of [...MOMENTS, ...MOMENTS.toReversed()]) {
			const unfolded = posedTogether(layoutGlyphsBetween(from, to, t));
			expect(draw(unfolded)).toEqual(svgPaths(unfolded));
		}
	});

	it('puts every glyph where the one-pose picture has it, to a tenth of a picture unit', () => {
		for (const t of MOMENTS)
			for (const glyph of layoutGlyphsBetween(from, to, t)) {
				const [x, y, scale] = (svgPlacement(glyph.slot).match(/-?[\d.]+/g) ?? []).map(Number);
				const together = new Map(svgPaths(posedTogether([glyph])).map((path) => [path.key, path.d]));
				for (const { key, d } of svgPaths(glyph.pose)) {
					const start = (outline: string) => cornersOf(outline.split('z')[0].slice(1))[0];
					const [own, placed] = [start(d), start(together.get(`${glyph.key}|${key}`) ?? '')];
					expect(Math.abs(own[0] * scale + x - placed[0])).toBeLessThan(0.15);
					expect(Math.abs(own[1] * scale + y - placed[1])).toBeLessThan(0.15);
				}
			}
	});

	it('paints whole glyphs in the order their solids need, wherever two are on different layers', () => {
		let compared = 0;
		for (const t of MOMENTS) {
			const glyphs = glyphsBackToFront(layoutGlyphsBetween(from, to, t));
			const bounds = glyphs.map((glyph) => posedTogether([glyph]).solids.map(solidBounds));
			for (let behind = 0; behind < glyphs.length; behind++)
				for (let front = behind + 1; front < glyphs.length; front++) {
					if (glyphs[behind].layer === glyphs[front].layer) continue;
					for (const a of bounds[behind])
						for (const b of bounds[front]) {
							if (!picturesOverlap(pictureBox(a), pictureBox(b))) continue;
							compared++;
							expect(endsBefore(b, a) && !endsBefore(a, b)).toBe(false);
						}
				}
		}
		expect(compared).toBeGreaterThan(1000);
	});

	it('leaves a glyph at rest its pose, so only the moving one is drawn again', () => {
		const [still, turning] = layoutGlyphs({
			items: from.items.slice(0, 2).map((item, index) => (index === 1 ? { ...item, yaw: 0.1 } : item)),
		});
		expect(still.pose).toBe(from.items[0].pose);
		expect(turning.pose).not.toBe(from.items[1].pose);
	});
});
