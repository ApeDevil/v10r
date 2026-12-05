/**
 * Random style generation and resolution.
 */

import { getPalette, PALETTE_IDS } from './palette-registry';
import { getRadius, RADIUS_IDS } from './radius-registry';
import type { PaletteId, RadiusId, ResolvedStyle, StyleConfig, TypographyId } from './types';
import { getTypography, TYPOGRAPHY_IDS } from './typography-registry';

interface GenerateOptions {
	/** Exclude these palette IDs from selection */
	excludePaletteIds?: PaletteId[];
	/** Exclude these typography IDs from selection */
	excludeTypographyIds?: TypographyId[];
	/** Exclude these radius IDs from selection */
	excludeRadiusIds?: RadiusId[];
}

function pickRandom<T>(items: readonly T[]): T {
	return items[Math.floor(Math.random() * items.length)];
}

/**
 * Generate a random style config.
 * Excludes provided IDs to avoid same-style re-rolls.
 */
export function generateRandomStyle(opts?: GenerateOptions): StyleConfig {
	let palettePool: readonly PaletteId[] = PALETTE_IDS;

	if (opts?.excludePaletteIds?.length) {
		const filtered = palettePool.filter((id) => !opts.excludePaletteIds?.includes(id));
		if (filtered.length > 0) palettePool = filtered;
	}

	let typographyPool: readonly TypographyId[] = TYPOGRAPHY_IDS;
	if (opts?.excludeTypographyIds?.length) {
		const filtered = typographyPool.filter((id) => !opts.excludeTypographyIds?.includes(id));
		if (filtered.length > 0) typographyPool = filtered;
	}

	let radiusPool: readonly RadiusId[] = RADIUS_IDS;
	if (opts?.excludeRadiusIds?.length) {
		const filtered = radiusPool.filter((id) => !opts.excludeRadiusIds?.includes(id));
		if (filtered.length > 0) radiusPool = filtered;
	}

	return {
		paletteId: pickRandom(palettePool),
		typographyId: pickRandom(typographyPool),
		radiusId: pickRandom(radiusPool),
	};
}

/**
 * Resolve a StyleConfig into a ResolvedStyle with display names.
 * Returns null if palette, typography, or radius ID is not found in registries.
 */
export function resolveStyle(config: StyleConfig): ResolvedStyle | null {
	const palette = getPalette(config.paletteId);
	const typography = getTypography(config.typographyId);
	const radius = getRadius(config.radiusId);

	if (!palette || !typography || !radius) return null;

	return {
		paletteId: config.paletteId,
		typographyId: config.typographyId,
		radiusId: config.radiusId,
		paletteName: palette.name,
		typographyName: typography.name,
		radiusName: radius.name,
	};
}

/**
 * The style of a page the build writes as a file, before any visitor exists: Ocean, Clean, Smooth.
 * A reader without scripting keeps it; for everyone else `app.html` replaces it before first paint.
 */
export const STATIC_DELIVERY_STYLE: ResolvedStyle = {
	paletteId: 'P1' as PaletteId,
	typographyId: 'T1' as TypographyId,
	radiusId: 'R2' as RadiusId,
	paletteName: 'Ocean',
	typographyName: 'Clean',
	radiusName: 'Smooth',
};
