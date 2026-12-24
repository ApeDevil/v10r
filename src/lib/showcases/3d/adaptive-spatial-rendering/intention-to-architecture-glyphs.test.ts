import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { GLYPH_TRANSFER_BUDGET } from '#lib/glyphs/glyph-budget.ts';
import { GLYPH_TONES, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { chapterCount, type NarrativeStation, narrativePose } from '#lib/glyphs/glyph-narrative.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { paintOrder } from '#lib/glyphs/isometric-projection.ts';
import { svgFill, svgPaths } from '#lib/glyphs/svg-backend.ts';
import { glyphSvgMarkup } from '#lib/server/showcases/product-browser/index.ts';
import {
	INTENTION_TO_ARCHITECTURE_GLYPHS,
	NARRATIVE_CHAPTERS,
	NARRATIVE_PATH,
	narrativeGlyph,
} from './intention-to-architecture-glyphs.ts';

const library = glyphLibrary(INTENTION_TO_ARCHITECTURE_GLYPHS);
const gzipBytes = (text: string) => gzipSync(text, { level: 9 }).byteLength;
const path: NarrativeStation[] = NARRATIVE_PATH.map((station) => ({
	pose: poseOf(library, station.glyph),
	...(station.interlude ? { interlude: true as const } : {}),
}));
/** Every 1/400 of a chapter: far finer than a scroll step moves the picture. */
const SAMPLES = 400;
const progressSamples = Array.from({ length: (NARRATIVE_CHAPTERS.length - 1) * SAMPLES + 1 }, (_, k) => k / SAMPLES);

describe('From Intention to Architecture glyphs', () => {
	it('pass the glyph validation every family passes, without a finding', () => {
		expect(validateGlyphs(INTENTION_TO_ARCHITECTURE_GLYPHS)).toEqual([]);
	});

	it('have one chapter per station that is not an interlude, in reading order', () => {
		expect(chapterCount(path)).toBe(NARRATIVE_CHAPTERS.length);
		expect(NARRATIVE_PATH.filter((station) => !station.interlude).map((station) => station.glyph)).toEqual(
			NARRATIVE_CHAPTERS.map(narrativeGlyph),
		);
		expect(NARRATIVE_PATH[0].interlude).toBeUndefined();
		expect(NARRATIVE_PATH.at(-1)?.interlude).toBeUndefined();
	});

	it('stay inside the glyph transfer budget, definition and server-rendered SVG', () => {
		for (const definition of INTENTION_TO_ARCHITECTURE_GLYPHS) {
			expect(gzipBytes(glyphSvgMarkup(poseOf(library, definition.id))), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.svgBytes,
			);
			expect(gzipBytes(JSON.stringify(definition)), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.definitionBytes,
			);
		}
	});

	it('have a full paint order in every frame of the whole path, so the SVG is exact while it moves', () => {
		const unordered = progressSamples.filter((progress) => paintOrder(narrativePose(path, progress)).unordered > 0);
		expect(unordered).toEqual([]);
	});

	it('keep the identity of the seed: its stones and keystone are in every chapter', () => {
		for (const station of path) {
			const keys = new Set(station.pose.solids.map((solid) => solid.key));
			expect(keys.has('keystone/stone')).toBe(true);
			for (const stone of ['a', 'b', 'c', 'd']) expect(keys.has(`concepts/${stone}`)).toBe(true);
		}
	});

	it('draw one face list in both backends: every feature in the SVG, every face in the vertex buffer', () => {
		const grey: [number, number, number] = [0.5, 0.5, 0.5];
		const palette = {
			tones: Object.fromEntries(GLYPH_TONES.map((tone) => [tone, grey])) as never,
			shade: grey,
			wash: grey,
		};
		for (const progress of [0, 0.5, 2.3, 3.7, 6]) {
			const pose = narrativePose(path, progress);
			const features = new Set(pose.solids.map((solid) => solid.key.split('/')[0]));
			expect(new Set(svgPaths(pose).map((path) => path.feature))).toEqual(features);
			expect(glyphVertices(pose, palette).triangles).toBe(triangleCount(facesOf(pose)));
		}
	});

	it('colour every visible face the same in both backends, moves and see-through faces included', () => {
		type Rgb = [number, number, number];
		const colours = new Map<string, Rgb>(
			[...GLYPH_TONES, 'shade', 'wash'].map((name, k) => [
				name,
				[(k * 37) % 101, (k * 61) % 101, (k * 83) % 101] as Rgb,
			]),
		);
		const resolve = (css: string): Rgb => {
			if (!css.startsWith('color-mix')) return colours.get(css) as Rgb;
			const inner = css.slice('color-mix(in srgb, '.length, -1);
			let depth = 0;
			const comma = [...inner].findIndex((char) => {
				if (char === '(') depth++;
				if (char === ')') depth--;
				return char === ',' && depth === 0;
			});
			const [, first, percent] = inner.slice(0, comma).match(/^(.*) (\d+)%$/) as RegExpMatchArray;
			const [a, b] = [resolve(first), resolve(inner.slice(comma + 2))];
			return a.map((channel, k) => b[k] + ((channel - b[k]) * Number(percent)) / 100) as Rgb;
		};
		const palette = {
			tones: Object.fromEntries(GLYPH_TONES.map((tone) => [tone, colours.get(tone)])) as never,
			shade: colours.get('shade') as Rgb,
			wash: colours.get('wash') as Rgb,
		};
		for (const progress of progressSamples.filter((_, k) => k % 90 === 0)) {
			const pose = narrativePose(path, progress);
			const { colors, triangles } = glyphVertices(pose, palette);
			const drawn = Array.from({ length: triangles }, (_, k) => colors.slice(k * 12, k * 12 + 4));
			for (const face of svgPaths(pose)) {
				const wanted = [...resolve(svgFill(face, (tone) => tone, 'shade', 'wash')), face.opacity * 100];
				const nearest = Math.min(
					...drawn.map((c) => Math.max(...wanted.map((w, k) => Math.abs(w - (k === 3 ? c[k] * 100 : c[k]))))),
				);
				expect(nearest, `${face.feature} at ${progress}`).toBeLessThanOrEqual(1);
			}
		}
	});

	it('never rename a solid: one that stands still between two stations keeps its key', () => {
		for (const [index, station] of path.slice(1).entries()) {
			const before = path[index].pose.solids;
			const keysBefore = new Set(before.map((solid) => solid.key));
			const place = (solid: (typeof before)[number]) =>
				JSON.stringify([solid.shape, solid.axis, solid.extent, solid.at]);
			const placed = new Map(before.map((solid) => [place(solid), solid.key]));
			expect(keysBefore.size, 'keys are unique within a station').toBe(before.length);
			for (const solid of station.pose.solids) {
				const was = placed.get(place(solid));
				if (was) expect(solid.key).toBe(was);
				if (keysBefore.has(solid.key)) expect(before.find((s) => s.key === solid.key)?.shape).toBe(solid.shape);
			}
		}
	});

	it('bound the work of a frame: the busiest frame stays a G3 glyph', () => {
		const busiest = Math.max(...progressSamples.map((progress) => narrativePose(path, progress).solids.length));
		const triangles = Math.max(
			...progressSamples.map((progress) => triangleCount(facesOf(narrativePose(path, progress)))),
		);
		expect(busiest).toBeLessThanOrEqual(64);
		expect(triangles).toBeLessThanOrEqual(2500);
	});
});
