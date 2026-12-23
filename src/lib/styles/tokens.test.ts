import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tokenBlock } from './css-tokens';
import { fontSize, zIndex } from './tokens';

const root = tokenBlock(readFileSync('src/app.css', 'utf8'), ':root');

const resolved = (value: string) => value.replace(/var\((--[\w-]+)\)/g, (_, name) => root.get(name) ?? '');

describe('the fluid type scale', () => {
	it.each(
		Object.entries(fontSize),
	)('%s stays zoomable: a rem term, and a maximum within 2.5× the minimum', (_, size) => {
		const clamp = /^clamp\(([\d.]+)rem, [\d.]+rem \+ [\d.]+vw, ([\d.]+)rem\)$/.exec(resolved(size));
		if (!clamp) throw new Error(`${size} is not clamp(rem, rem + vw, rem)`);
		expect(Number(clamp[2]) / Number(clamp[1])).toBeLessThanOrEqual(2.5);
	});
});

describe('the stacking order', () => {
	it('names only layers the stylesheet defines, with a modal above the scrim and a tooltip above a modal', () => {
		const level = (layer: keyof typeof zIndex) => Number(resolved(resolved(zIndex[layer])));
		for (const layer of Object.keys(zIndex) as (keyof typeof zIndex)[]) expect(level(layer), layer).toBeGreaterThan(0);
		expect(level('panel')).toBeLessThan(level('overlay'));
		expect(level('overlay')).toBeLessThan(level('modal'));
		expect(level('modal')).toBeLessThan(level('tooltip'));
	});
});
