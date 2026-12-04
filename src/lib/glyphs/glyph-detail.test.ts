import { describe, expect, it } from 'vitest';
import { box, feature, type GlyphDefinition, glyphLibrary } from './glyph-definition.ts';
import { atDetail, COMPACT_BELOW, DETAIL_HOLD, detailAt } from './glyph-detail.ts';
import { poseOf } from './glyph-pose.ts';

describe('detailAt', () => {
	it('draws a glyph compact below the threshold and in full from it on', () => {
		expect(detailAt(COMPACT_BELOW - 1)).toBe('compact');
		expect(detailAt(COMPACT_BELOW)).toBe('full');
		expect(detailAt(48)).toBe('compact');
		expect(detailAt(160)).toBe('full');
	});

	it('keeps what a glyph on show is drawn with until its size is clearly past the threshold', () => {
		for (const side of [
			COMPACT_BELOW - DETAIL_HOLD,
			COMPACT_BELOW - 1,
			COMPACT_BELOW,
			COMPACT_BELOW + DETAIL_HOLD - 1,
		]) {
			expect(detailAt(side, 'full'), `${side}`).toBe('full');
			if (side < COMPACT_BELOW + DETAIL_HOLD) expect(detailAt(side, 'compact'), `${side}`).toBe('compact');
		}
		expect(detailAt(COMPACT_BELOW - DETAIL_HOLD - 1, 'full')).toBe('compact');
		expect(detailAt(COMPACT_BELOW + DETAIL_HOLD, 'compact')).toBe('full');
	});

	it('never flips back and forth while a size wanders around the threshold', () => {
		let held = detailAt(80);
		let changes = 0;
		for (const side of [73, 71, 72, 70, 73, 71, 69, 72, 74, 70]) {
			const next = detailAt(side, held);
			if (next !== held) changes++;
			held = next;
		}
		expect(changes).toBe(0);
	});
});

describe('atDetail', () => {
	const unit: GlyphDefinition = {
		id: 'unit',
		level: 'G1',
		intent: 'a housing with a seam and a circuit',
		features: [
			feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
			feature('seam', 'seam', [box('line', [0.01, 0.3, 0.005], [0, 0, 0.21], 'trim')], { detail: true }),
			feature('circuit', 'circuit', [box('ring', [0.2, 0.03, 0.2], [0, 0.22, 0], 'refrigerant')], {
				relevance: 'function',
			}),
		],
	};
	const system: GlyphDefinition = {
		id: 'system',
		level: 'G3',
		intent: 'the unit, placed',
		members: [{ id: 'unit', glyph: 'unit', at: [0, 0, 0], scale: 0.5 }],
	};
	const library = glyphLibrary([unit, system]);
	const keys = (id: string, detail: 'compact' | 'full') =>
		atDetail(poseOf(library, id), detail).solids.map((solid) => solid.key);

	it('leaves out what is marked detail and nothing else, in a glyph and in its members', () => {
		expect(keys('unit', 'full')).toEqual(['housing/shell', 'seam/line', 'circuit/ring']);
		expect(keys('unit', 'compact')).toEqual(['housing/shell', 'circuit/ring']);
		expect(keys('system', 'compact')).toEqual(['unit/housing/shell', 'unit/circuit/ring']);
	});

	it('is the same pose when nothing is left out', () => {
		const pose = poseOf(library, 'unit');
		expect(atDetail(pose, 'full')).toBe(pose);
	});
});
