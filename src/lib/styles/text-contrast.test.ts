import { readFileSync } from 'node:fs';
import { wcagContrast } from 'culori';
import { describe, expect, it } from 'vitest';
import { resolveColor, srgbHex, tokenBlock } from './css-tokens';
import { PALETTE_REGISTRY } from './random/palette-registry';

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

const HUES = [
	'--color-primary',
	'--color-accent',
	'--color-success',
	'--color-error',
	'--color-info',
	'--color-warning-fg',
];
const PAIRS = [
	['--color-on-primary', '--color-primary'],
	['--color-on-accent', '--color-accent'],
	['--color-on-secondary', '--color-secondary'],
	['--color-on-warning', '--color-warning'],
	['--color-on-primary-container', '--color-primary-container'],
	['--color-on-accent-container', '--color-accent-container'],
	['--color-primary', '--color-primary-container'],
	['--color-success', '--color-success-light'],
	['--color-warning-fg', '--color-warning-light'],
	['--color-error', '--color-error-light'],
	['--color-success-fg', '--color-success-bg'],
	['--color-warning-fg', '--color-warning-bg'],
	['--color-info-fg', '--color-info-bg'],
	['--color-error-fg', '--color-error-bg'],
];

const looks = (['light', 'dark'] as const).flatMap((theme) =>
	[null, ...PALETTES].map((palette) => [theme, palette ?? 'default', tokensOf(theme, palette)] as const),
);

const palettes = looks.filter(([, name]) => name !== 'default');
const PAGE_SURFACES = ['--color-bg', '--surface-1', '--surface-2', '--surface-3'];

function tintContrast(tokens: Map<string, string>, hue: string, share: number, surface: string): number {
	const [text, base] = [hue, surface].map((name) => srgbHex(resolveColor(name, tokens) ?? [0, 0, 0]));
	const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
	const under = channels(base);
	const [red, green, blue] = channels(text).map((channel, at) => channel * share + under[at] * (1 - share));
	return wcagContrast(text, `rgb(${red}, ${green}, ${blue})`);
}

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

	it.each(
		looks,
	)('%s theme, %s palette: every coloured text reads at 4.5:1 on every surface', (_theme, _name, tokens) => {
		const failing = HUES.flatMap((text) =>
			SURFACES.map((surface) => ({ text, surface, ratio: contrast(tokens, text, surface) })),
		).filter(({ ratio }) => ratio < 4.5);
		expect(failing).toEqual([]);
	});

	it.each(looks)('%s theme, %s palette: every text reads at 4.5:1 on the fill made for it', (_theme, _name, tokens) => {
		const failing = PAIRS.map(([text, fill]) => ({ text, fill, ratio: contrast(tokens, text, fill) })).filter(
			({ ratio }) => ratio < 4.5,
		);
		expect(failing).toEqual([]);
	});

	it.each(palettes)('%s theme, %s palette: a hue reads at 4.5:1 on a light tint of itself', (_theme, _name, tokens) => {
		const failing = [...HUES.map((hue) => [hue, 0.12] as const), ['--color-muted', 0.15] as const]
			.flatMap(([hue, share]) =>
				PAGE_SURFACES.map((surface) => ({ hue, surface, ratio: tintContrast(tokens, hue, share, surface) })),
			)
			.filter(({ ratio }) => ratio < 4.5);
		expect(failing).toEqual([]);
	});

	it('gives the style picker the colours the stylesheet paints', () => {
		for (const { id, light, dark } of PALETTE_REGISTRY)
			for (const [theme, colors] of [
				['light', light],
				['dark', dark],
			] as const) {
				const tokens = tokensOf(theme, id);
				for (const [name, value] of Object.entries(colors)) {
					const token = name.startsWith('surface-') ? `--${name}` : `--color-${name}`;
					const offered = resolveColor('--offered', new Map([['--offered', value]]));
					expect(resolveColor(token, tokens), `${id} ${theme} ${name}`).toEqual(offered);
				}
			}
	});
});
