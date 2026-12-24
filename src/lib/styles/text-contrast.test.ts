import { readFileSync } from 'node:fs';
import { wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import { resolveColor, srgbHex, tokenBlock } from './css-tokens';

const css = readFileSync('src/app.css', 'utf8');
const PALETTES = [...new Set([...css.matchAll(/^\[data-palette="(\w+)"\] \{/gm)].map((match) => match[1]))];

function tokensOf(theme: 'light' | 'dark', palette: string | null): Map<string, string> {
	const blocks = [':root', palette && `[data-palette="${palette}"]`];
	if (theme === 'dark') blocks.push('.dark', palette && `.dark[data-palette="${palette}"]`);
	return new Map(blocks.flatMap((selector) => (selector ? [...tokenBlock(css, selector)] : [])));
}

function contrast(tokens: Map<string, string>, a: string, b: string): number {
	const [first, second] = [a, b].map((name) => {
		const color = resolveColor(name, tokens);
		if (!color) throw new Error(`${name} is not a readable colour`);
		return srgbHex(color);
	});
	return wcagContrast(first, second);
}

const TEXT = ['--color-fg', '--color-body', '--color-heading', '--color-muted'];
const SURFACES = ['--color-bg', '--surface-1', '--surface-2', '--surface-3', '--color-input', '--color-subtle'];

const looks = (['light', 'dark'] as const).flatMap((theme) =>
	[null, ...PALETTES].map((palette) => [theme, palette ?? 'default', tokensOf(theme, palette)] as const),
);

describe('text and field contrast', () => {
	it('covers every shipped palette', () => {
		expect(PALETTES.length).toBeGreaterThanOrEqual(8);
	});

	it.each(looks)('%s theme, %s palette: every text token reads at 4.5:1 on every surface', (_theme, _name, tokens) => {
		const failing = TEXT.flatMap((text) =>
			SURFACES.map((surface) => ({ text, surface, ratio: contrast(tokens, text, surface) })),
		).filter(({ ratio }) => ratio < 4.5);
		expect(failing).toEqual([]);
	});

	it.each(looks)('%s theme, %s palette: field edges at 3:1, an error message at 4.5:1', (_theme, _name, tokens) => {
		expect(contrast(tokens, '--color-input-border', '--color-input')).toBeGreaterThanOrEqual(3);
		expect(contrast(tokens, '--color-error-fg', '--color-error-bg')).toBeGreaterThanOrEqual(4.5);
	});
});
