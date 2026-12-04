/**
 * What the glyph laboratory lets a reviewer vary about the visual language, as plain numbers
 * that fit in a link: a look under review is reproduced by its address, not by a description.
 * The four variants are the directions the laboratory compares.
 */
import { GLYPH_LOOK, type GlyphLook, type RelevanceLook, UNIFORM_LOOK } from '#lib/glyphs/glyph-look.ts';

export const GLYPH_FAMILIES = ['phase-2', 'refined'] as const;
export type GlyphFamily = (typeof GLYPH_FAMILIES)[number];

/**
 * How "less present" is drawn. `simulated` pales a face towards the surface behind and keeps it
 * solid; `true` lets what is behind show through; `hybrid` does half of each.
 */
export const TRANSPARENCIES = ['none', 'simulated', 'true', 'hybrid'] as const;
export type Transparency = (typeof TRANSPARENCIES)[number];

/** How much of a glyph the sheet draws: what its size gets, or the same for every size. */
export const DETAIL_CHOICES = ['auto', 'full', 'compact'] as const;
export type DetailChoice = (typeof DETAIL_CHOICES)[number];

/** Every number is a whole percent. */
export interface LookSettings {
	family: GlyphFamily;
	transparency: Transparency;
	ground: number;
	floor: number;
	wall: number;
	water: number;
	/** How much colour the context loses to the surface behind. */
	contextWash: number;
	contextContrast: number;
	subjectContrast: number;
	/** How far the equipment is paled so that functional colours carry further. */
	emphasis: number;
	detail: DetailChoice;
}

const percent = (value: number | undefined, fallback: number) => Math.round((value ?? fallback) * 100);

const STANDARD: LookSettings = {
	family: 'refined',
	transparency: 'true',
	ground: percent(GLYPH_LOOK.contextTones.ground?.opacity, 1),
	floor: percent(GLYPH_LOOK.contextTones.floor?.opacity, 1),
	wall: percent(GLYPH_LOOK.contextTones.wall?.opacity, 1),
	water: percent(GLYPH_LOOK.contextTones.groundwater?.opacity, 1),
	contextWash: percent(GLYPH_LOOK.relevance.context.wash, 0),
	contextContrast: percent(GLYPH_LOOK.relevance.context.contrast, 1),
	subjectContrast: percent(GLYPH_LOOK.relevance.subject.contrast, 1),
	emphasis: percent(GLYPH_LOOK.relevance.subject.wash, 0),
	detail: 'auto',
};

/** The four directions under review. `d` is the standard look on the refined family. */
export const LOOK_VARIANTS = {
	a: { ...STANDARD, family: 'phase-2', transparency: 'none' },
	b: { ...STANDARD, family: 'phase-2' },
	c: { ...STANDARD, transparency: 'none' },
	d: STANDARD,
} as const satisfies Record<string, LookSettings>;
export type LookVariant = keyof typeof LOOK_VARIANTS;
export const DEFAULT_VARIANT: LookVariant = 'd';

const NUMBERS = [
	'ground',
	'floor',
	'wall',
	'water',
	'contextWash',
	'contextContrast',
	'subjectContrast',
	'emphasis',
] as const satisfies readonly (keyof LookSettings)[];

/** Sliders stop here: beyond 140 % contrast the shaded faces of a housing turn black. */
export const CONTRAST_LIMIT = 140;

/** The settings a look is made from. A `none` transparency draws the context as solid as the rest. */
export function lookOf(settings: LookSettings): GlyphLook {
	const subject = { opacity: 1, wash: settings.emphasis / 100, contrast: settings.subjectContrast / 100 };
	const relevance = {
		function: GLYPH_LOOK.relevance.function,
		subject,
		support: { ...GLYPH_LOOK.relevance.support, contrast: subject.contrast * GLYPH_LOOK.relevance.support.contrast },
	};
	if (settings.transparency === 'none')
		return { relevance: { ...relevance, context: UNIFORM_LOOK.relevance.context }, contextTones: {} };
	const kept = 1 - settings.contextWash / 100;
	const present = (share: number): Partial<RelevanceLook> => {
		const presence = share / 100;
		if (settings.transparency === 'true') return { opacity: presence };
		if (settings.transparency === 'simulated') return { opacity: 1, wash: 1 - presence * kept };
		const half = Math.sqrt(presence);
		return { opacity: half, wash: 1 - half * kept };
	};
	return {
		relevance: {
			...relevance,
			context: { opacity: 1, wash: settings.contextWash / 100, contrast: settings.contextContrast / 100 },
		},
		contextTones: {
			ground: present(settings.ground),
			floor: present(settings.floor),
			wall: present(settings.wall),
			groundwater: present(settings.water),
		},
	};
}

/** The variant a link names, with whatever the link changes about it. Unknown values are ignored. */
export function settingsFromQuery(query: Pick<URLSearchParams, 'get' | 'has'>): {
	variant: LookVariant;
	settings: LookSettings;
} {
	const named = query.get('variant') ?? '';
	const variant = named in LOOK_VARIANTS ? (named as LookVariant) : DEFAULT_VARIANT;
	const settings: LookSettings = { ...LOOK_VARIANTS[variant] };
	const transparency = query.get('transparency');
	if (TRANSPARENCIES.includes(transparency as Transparency)) settings.transparency = transparency as Transparency;
	for (const key of NUMBERS) {
		const value = Number(query.get(key) ?? Number.NaN);
		if (Number.isFinite(value))
			settings[key] = Math.min(key.endsWith('Contrast') ? CONTRAST_LIMIT : 100, Math.max(0, Math.round(value)));
	}
	const detail = query.get('detail');
	if (DETAIL_CHOICES.includes(detail as DetailChoice)) settings.detail = detail as DetailChoice;
	return { variant, settings };
}

/** The shortest query that reproduces `settings`: the variant, then only what differs from it. */
export function queryOf(variant: LookVariant, settings: LookSettings): URLSearchParams {
	const query = new URLSearchParams({ variant });
	const preset: LookSettings = LOOK_VARIANTS[variant];
	if (settings.transparency !== preset.transparency) query.set('transparency', settings.transparency);
	for (const key of NUMBERS) if (settings[key] !== preset[key]) query.set(key, String(settings[key]));
	if (settings.detail !== preset.detail) query.set('detail', settings.detail);
	return query;
}
