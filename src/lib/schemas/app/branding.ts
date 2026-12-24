import * as v from 'valibot';
import { singleLine, textBlock, unixLineBreaks } from '../text-rules.ts';

const oklchColor = v.pipe(
	v.string(),
	v.maxLength(64, 'Must be a valid oklch() color'),
	v.regex(/^oklch\(\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*\)$/, 'Must be a valid oklch() color'),
);

export const paletteColorsSchema = v.object({
	bg: oklchColor,
	fg: oklchColor,
	body: oklchColor,
	heading: oklchColor,
	muted: oklchColor,
	border: oklchColor,
	subtle: oklchColor,
	primary: oklchColor,
	'primary-hover': oklchColor,
	'primary-container': oklchColor,
	'on-primary-container': oklchColor,
	'primary-dim': oklchColor,
	'on-primary': oklchColor,
	secondary: oklchColor,
	'on-secondary': oklchColor,
	accent: v.optional(oklchColor),
	'accent-hover': v.optional(oklchColor),
	'on-accent': v.optional(oklchColor),
	'accent-container': v.optional(oklchColor),
	'on-accent-container': v.optional(oklchColor),
	input: oklchColor,
	'input-border': oklchColor,
	'surface-1': oklchColor,
	'surface-2': oklchColor,
	'surface-3': oklchColor,
});

export const customPaletteSchema = v.object({
	name: v.pipe(v.string(), v.minLength(1, 'Name is required'), v.maxLength(50, 'Max 50 characters'), singleLine()),
	description: v.optional(
		v.pipe(v.string(), unixLineBreaks(), v.maxLength(200, 'Max 200 characters'), textBlock()),
		'',
	),
	basePaletteId: v.pipe(v.string(), v.maxLength(64, 'Unknown base palette'), singleLine('Unknown base palette')),
	accentOffset: v.optional(v.pipe(v.number(), v.minValue(-60), v.maxValue(60)), 0),
	lightColors: paletteColorsSchema,
	darkColors: paletteColorsSchema,
});
