import { describe, expect, it } from 'vitest';
import { box, feature, type GlyphDefinition, glyphLibrary } from './glyph-definition.ts';
import { glyphsNeeded, lineageOf, poseOf, resolveGlyph } from './glyph-pose.ts';

const base: GlyphDefinition = {
	id: 'base',
	level: 'G1',
	intent: 'base',
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
		feature('control', 'control', [box('panel', [0.1, 0.1, 0.02], [0, 0, 0.21], 'trim')]),
	],
};
const special: GlyphDefinition = {
	id: 'special',
	level: 'G2',
	from: 'base',
	intent: 'special',
	without: ['control'],
	features: [
		feature('housing', 'taller housing', [box('shell', [0.4, 0.6, 0.4], [0, 0, 0], 'casing')]),
		feature('fan', 'fan', [box('blade', [0.1, 0.1, 0.02], [0, 0, 0.21], 'trim')]),
	],
};
const pair: GlyphDefinition = {
	id: 'pair',
	level: 'G3',
	intent: 'pair',
	members: [
		{ id: 'left', glyph: 'base', at: [-0.25, 0, 0], scale: 0.5 },
		{ id: 'right', glyph: 'special', at: [0.25, 0, 0], scale: 0.5 },
	],
};
const library = glyphLibrary([base, special, pair]);

describe('resolveGlyph', () => {
	it('keeps an inherited feature in its place, replaces it by id and removes what is stated as without', () => {
		const glyph = resolveGlyph(library, 'special');
		expect(glyph.lineage).toEqual(['base']);
		expect(glyph.features.map((item) => [item.id, item.statedBy])).toEqual([
			['housing', 'special'],
			['fan', 'special'],
		]);
		expect(glyph.features[0].solids[0]).toMatchObject({ size: [0.4, 0.6, 0.4] });
	});

	it('resolves the same definitions to the same pose every time', () => {
		expect(JSON.stringify(poseOf(library, 'pair'))).toBe(
			JSON.stringify(poseOf(glyphLibrary([pair, special, base]), 'pair')),
		);
	});

	it('refuses a missing parent and a cycle', () => {
		expect(() => lineageOf(glyphLibrary([{ ...special, from: 'nowhere' }]), 'special')).toThrow();
		const loop = glyphLibrary([
			{ ...base, from: 'special' },
			{ ...special, from: 'base' },
		]);
		expect(() => lineageOf(loop, 'base')).toThrow();
	});
});

describe('poseOf', () => {
	it('gives every solid a key that says which feature states it', () => {
		expect(poseOf(library, 'special').solids.map((solid) => solid.key)).toEqual(['housing/shell', 'fan/blade']);
	});

	it('places a member scaled, moved and prefixed by its member id', () => {
		const solids = poseOf(library, 'pair').solids;
		expect(solids.map((solid) => solid.key)).toEqual([
			'left/housing/shell',
			'left/control/panel',
			'right/housing/shell',
			'right/fan/blade',
		]);
		expect(solids[0].extent).toEqual([0.2, 0.2, 0.2]);
		expect(solids[0].at).toEqual([-0.25, 0, 0]);
		expect(solids[3].at[2]).toBeCloseTo(0.105);
	});
});

describe('glyphsNeeded', () => {
	it('returns the asked glyphs with everything they inherit from or are made of, in library order', () => {
		expect(glyphsNeeded(library, ['special']).map((glyph) => glyph.id)).toEqual(['base', 'special']);
		expect(glyphsNeeded(library, ['pair']).map((glyph) => glyph.id)).toEqual(['base', 'special', 'pair']);
		expect(glyphsNeeded(library, ['base', 'base']).map((glyph) => glyph.id)).toEqual(['base']);
	});

	it('is enough to draw the asked glyphs exactly as the whole library does', () => {
		const slice = glyphLibrary(glyphsNeeded(library, ['pair']));
		expect(poseOf(slice, 'pair')).toEqual(poseOf(library, 'pair'));
	});
});
