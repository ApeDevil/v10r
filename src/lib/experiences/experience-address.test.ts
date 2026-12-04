import { describe, expect, it } from 'vitest';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { addressOf, assistantHandoffLinks, handoffPrompt, stateFromAddress } from './experience-address.ts';

describe('state ↔ address', () => {
	it('every state survives the round trip through its address', () => {
		for (const classId of ['', ...HEAT_PUMP_CLASSES.map((productClass) => productClass.id)]) {
			expect(stateFromAddress(addressOf({ classId }))).toEqual({ classId });
		}
	});

	it('only the path counts: any origin, any locale, a trailing slash, a bare id', () => {
		const want = { classId: 'heat-pump/air-to-water/split' };
		expect(stateFromAddress('https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water/split')).toEqual(
			want,
		);
		expect(
			stateFromAddress('http://localhost:5173/de/showcases/3d/product-browser/heat-pump/air-to-water/split/'),
		).toEqual(want);
		expect(stateFromAddress('/ru/showcases/3d/product-browser/heat-pump/air-to-water/split')).toEqual(want);
		expect(stateFromAddress('heat-pump/air-to-water/split')).toEqual(want);
		expect(stateFromAddress('https://www.v10r.dev/de/showcases/3d/product-browser')).toEqual({ classId: '' });
	});

	it('refuses what is not a product-browser state', () => {
		expect(stateFromAddress('https://www.v10r.dev/showcases/3d/product-browser/glyphs')).toBeUndefined();
		expect(stateFromAddress('https://www.v10r.dev/showcases/3d/mcp')).toBeUndefined();
		expect(stateFromAddress('heat-pump/fusion')).toBeUndefined();
		expect(stateFromAddress('')).toBeUndefined();
		expect(stateFromAddress('https://')).toBeUndefined();
		expect(stateFromAddress(`/${'a'.repeat(3000)}`)).toBeUndefined();
	});

	it('handoff links carry the address inside a prompt', () => {
		const address = addressOf({ classId: 'heat-pump' });
		expect(handoffPrompt(address)).toContain(address);
		const links = assistantHandoffLinks(address);
		expect(decodeURIComponent(new URL(links.chatgpt).searchParams.get('q') ?? '')).toContain(address);
		expect(new URL(links.claude).hostname).toBe('claude.ai');
	});
});
