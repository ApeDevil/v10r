import { describe, expect, it } from 'vitest';
import { mixSrgb, oklchToSrgb, resolveColor, srgbHex, tokenBlock, varNames } from './css-tokens.ts';

describe('design tokens outside the stylesheet', () => {
	it('oklch converts to sRGB at the known points', () => {
		expect(srgbHex(oklchToSrgb(1, 0, 0))).toBe('#ffffff');
		expect(srgbHex(oklchToSrgb(0, 0, 0))).toBe('#000000');
		// CSS Color 4 reference: oklch(0.628 0.2577 29.23) is sRGB red.
		expect(srgbHex(oklchToSrgb(0.628, 0.2577, 29.23))).toBe('#ff0000');
	});

	it('follows var() references and reads hex', () => {
		const css = '\n:root {\n\t--a: oklch(1 0 0);\n\t--b: var(--a);\n\t--c: #102030; /* note */\n\t--d: 1rem;\n}\n';
		const tokens = tokenBlock(css, ':root');
		expect(srgbHex(resolveColor('--b', tokens) ?? [0, 0, 0])).toBe('#ffffff');
		expect(srgbHex(resolveColor('--c', tokens) ?? [0, 0, 0])).toBe('#102030');
		expect(resolveColor('--d', tokens)).toBeUndefined();
		expect(resolveColor('--missing', tokens)).toBeUndefined();
		expect(varNames('a: var(--x); b: var( --y )')).toEqual(['--x', '--y']);
	});

	it('mixes as color-mix(in srgb) does', () => {
		expect(srgbHex(mixSrgb([1, 1, 1], 50, [0, 0, 0]))).toBe('#808080');
		expect(mixSrgb([1, 0, 0], 100, [0, 0, 1])).toEqual([1, 0, 0]);
	});
});
