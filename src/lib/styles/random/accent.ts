/**
 * Isomorphic — runs server-side (SSR injection) and client-side (editor preview).
 */

import { contrastRatio } from './contrast';
import { formatOklch, parseOklch } from './oklch';

export interface AccentTokens {
	accent: string;
	'accent-hover': string;
	'on-accent': string;
	'accent-container': string;
	'on-accent-container': string;
}

/**
 * @param primaryOklch - Primary color as oklch() string (e.g., "oklch(0.50 0.14 230)")
 * @param offset - Hue offset in degrees (-60 to +60). 0 = monochrome (accent equals primary).
 */
export function deriveAccentTokens(primaryOklch: string, offset: number): AccentTokens {
	const primary = parseOklch(primaryOklch);
	const primaryH = primary.h ?? 0;
	const primaryC = primary.c;
	const primaryL = primary.l;

	const accentH = primaryH + offset;
	const accentC = primaryC * 0.65;
	const accentL = primaryL;

	const accent = formatOklch({ mode: 'oklch', l: accentL, c: accentC, h: accentH });

	const accentHover = formatOklch({
		mode: 'oklch',
		l: accentL - 0.06,
		c: accentC,
		h: accentH,
	});

	const onAccent = pickContrastText(accentL, accentC, accentH);

	const containerL = Math.min(accentL + 0.35, 0.95);
	const containerC = accentC * 0.45;
	const accentContainer = formatOklch({
		mode: 'oklch',
		l: containerL,
		c: containerC,
		h: accentH,
	});

	const onAccentContainer = pickContrastText(containerL, containerC, accentH);

	return {
		accent,
		'accent-hover': accentHover,
		'on-accent': onAccent,
		'accent-container': accentContainer,
		'on-accent-container': onAccentContainer,
	};
}

function pickContrastText(bgL: number, bgC: number, bgH: number): string {
	const bg = formatOklch({ mode: 'oklch', l: bgL, c: bgC, h: bgH });

	const dark = formatOklch({ mode: 'oklch', l: 0.2, c: Math.min(bgC * 0.3, 0.03), h: bgH });
	const light = formatOklch({ mode: 'oklch', l: 0.95, c: Math.min(bgC * 0.15, 0.015), h: bgH });

	const darkRatio = contrastRatio(dark, bg);
	const lightRatio = contrastRatio(light, bg);

	return darkRatio >= lightRatio ? dark : light;
}
