import { describe, expect, it } from 'vitest';
import { GLYPH_LOOK, UNIFORM_LOOK } from '#lib/glyphs/glyph-look.ts';
import { DEFAULT_VARIANT, LOOK_VARIANTS, lookOf, queryOf, settingsFromQuery } from './look-settings.ts';

describe('look settings', () => {
	it('make the standard look from the default variant, so the laboratory starts on what the browser draws', () => {
		const look = lookOf(LOOK_VARIANTS[DEFAULT_VARIANT]);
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

	it('draw the Phase 2 picture in variant a: nothing recedes', () => {
		expect(LOOK_VARIANTS.a.family).toBe('phase-2');
		expect(lookOf(LOOK_VARIANTS.a).relevance.context).toEqual(UNIFORM_LOOK.relevance.context);
		expect(lookOf(LOOK_VARIANTS.a).contextTones).toEqual({});
	});

	it('keep context solid when transparency is simulated, and pale it instead', () => {
		const look = lookOf({ ...LOOK_VARIANTS.d, transparency: 'simulated' });
		expect(look.contextTones.wall?.opacity).toBe(1);
		expect(look.contextTones.wall?.wash).toBeGreaterThan(look.contextTones.groundwater?.wash ?? 1);
	});

	it('split the receding between opacity and paleness in the hybrid', () => {
		const through = lookOf({ ...LOOK_VARIANTS.d, transparency: 'true' }).contextTones.ground?.opacity ?? 0;
		const hybrid = lookOf({ ...LOOK_VARIANTS.d, transparency: 'hybrid' }).contextTones.ground;
		expect(hybrid?.opacity).toBeGreaterThan(through);
		expect(hybrid?.opacity).toBeLessThan(1);
		expect(hybrid?.wash).toBeGreaterThan(0);
	});

	it('survive a round trip through a link, which states only what differs from its variant', () => {
		const settings = { ...LOOK_VARIANTS.b, wall: 55, transparency: 'hybrid' as const, detail: 'compact' as const };
		const query = queryOf('b', settings);
		expect([...query.keys()].sort()).toEqual(['detail', 'transparency', 'variant', 'wall']);
		expect(settingsFromQuery(query)).toEqual({ variant: 'b', settings });
		expect(queryOf('d', LOOK_VARIANTS.d).toString()).toBe('variant=d');
	});

	it('ignore what a link cannot mean', () => {
		const { variant, settings } = settingsFromQuery(
			new URLSearchParams('variant=z&wall=900&ground=abc&transparency=fog'),
		);
		expect(variant).toBe(DEFAULT_VARIANT);
		expect(settings).toEqual({ ...LOOK_VARIANTS[DEFAULT_VARIANT], wall: 100 });
	});
});
