import { describe, expect, it } from 'vitest';
import { GLYPH_LOOK, UNIFORM_LOOK } from '#lib/glyphs/glyph-look.ts';
import { lookOf, queryOf, STANDARD_SETTINGS, settingsFromQuery } from './look-settings.ts';

describe('look settings', () => {
	it('make the standard look from the standard settings, so the laboratory starts on what the browser draws', () => {
		const look = lookOf(STANDARD_SETTINGS);
		expect(look.relevance.subject).toEqual(GLYPH_LOOK.relevance.subject);
		expect(look.relevance.function).toEqual(GLYPH_LOOK.relevance.function);
		for (const tone of ['ground', 'floor', 'wall', 'groundwater'] as const) {
			const drawn = { ...look.relevance.context, ...look.contextTones[tone] };
			const standard = { ...GLYPH_LOOK.relevance.context, ...GLYPH_LOOK.contextTones[tone] };
			expect(drawn.opacity, tone).toBeCloseTo(standard.opacity, 5);
			expect(drawn.wash, tone).toBeCloseTo(standard.wash, 5);
			expect(drawn.contrast, tone).toBeCloseTo(standard.contrast, 5);
		}
	});

	it('let nothing recede when transparency is none', () => {
		const solid = lookOf({ ...STANDARD_SETTINGS, transparency: 'none' });
		expect(solid.relevance.context).toEqual(UNIFORM_LOOK.relevance.context);
		expect(solid.contextTones).toEqual({});
	});

	it('keep context solid when transparency is simulated, and pale it instead', () => {
		const look = lookOf({ ...STANDARD_SETTINGS, transparency: 'simulated' });
		expect(look.contextTones.wall?.opacity).toBe(1);
		expect(look.contextTones.wall?.wash).toBeGreaterThan(look.contextTones.groundwater?.wash ?? 1);
	});

	it('split the receding between opacity and paleness in the hybrid', () => {
		const through = lookOf({ ...STANDARD_SETTINGS, transparency: 'true' }).contextTones.ground?.opacity ?? 0;
		const hybrid = lookOf({ ...STANDARD_SETTINGS, transparency: 'hybrid' }).contextTones.ground;
		expect(hybrid?.opacity).toBeGreaterThan(through);
		expect(hybrid?.opacity).toBeLessThan(1);
		expect(hybrid?.wash).toBeGreaterThan(0);
	});

	it('survive a round trip through a link, which states only what differs from the standard look', () => {
		const settings = { ...STANDARD_SETTINGS, wall: 55, transparency: 'hybrid' as const, detail: 'compact' as const };
		const query = queryOf(settings);
		expect([...query.keys()].sort()).toEqual(['detail', 'transparency', 'wall']);
		expect(settingsFromQuery(query)).toEqual(settings);
		expect(queryOf(STANDARD_SETTINGS).toString()).toBe('');
	});

	it('ignore what a link cannot mean', () => {
		const settings = settingsFromQuery(new URLSearchParams('variant=z&wall=900&ground=abc&transparency=fog'));
		expect(settings).toEqual({ ...STANDARD_SETTINGS, wall: 100 });
	});
});
