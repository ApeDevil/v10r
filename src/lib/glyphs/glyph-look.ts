/**
 * A look: how much each relevance shows. The definition says how much a feature matters
 * (`relevance`); a look says what that means on screen. They are apart so that the same glyphs
 * can be drawn in another look (the laboratory compares several) and so that no colour, object
 * kind or backend decides importance.
 *
 * Three numbers per relevance are the whole mechanism:
 * - `opacity`: what lies behind shows through (true transparency);
 * - `wash`: the share of the colour replaced by the surface the glyph stands on, which pales
 *   and desaturates it at once (transparency simulated, nothing shows through);
 * - `contrast`: how much of the shading between faces is kept.
 *
 * Both render backends draw the whole numbers `faceAppearance` returns, so they cannot disagree.
 */
import type { GlyphRelevance, GlyphTone } from './glyph-definition.ts';

export interface RelevanceLook {
	/** 0–1. */
	opacity: number;
	/** 0–1. */
	wash: number;
	/** 0 draws every face in its plain tone; 1 keeps the full shading. */
	contrast: number;
}

export interface GlyphLook {
	relevance: Readonly<Record<GlyphRelevance, RelevanceLook>>;
	/**
	 * What differs per tone, for `context` features only: water reads at a different opacity
	 * than a wall. A wall that is the subject of its glyph is untouched by this.
	 */
	contextTones: Readonly<Partial<Record<GlyphTone, Partial<RelevanceLook>>>>;
}

const PLAIN: RelevanceLook = { opacity: 1, wash: 0, contrast: 1 };

/** Everything solid and equally shaded: the baseline to compare against. */
export const UNIFORM_LOOK: GlyphLook = {
	relevance: { function: PLAIN, subject: PLAIN, support: PLAIN, context: PLAIN },
	contextTones: {},
};

/**
 * The standard look. Technology is solid and fully shaded; what it stands on keeps its natural
 * colour but is pale, flat and see-through, so equipment behind a wall stays visible.
 */
export const GLYPH_LOOK: GlyphLook = {
	relevance: {
		function: PLAIN,
		subject: PLAIN,
		support: { opacity: 1, wash: 0.12, contrast: 0.8 },
		context: { opacity: 0.35, wash: 0.12, contrast: 0.6 },
	},
	contextTones: {
		groundwater: { opacity: 0.45 },
		ground: { opacity: 0.35 },
		floor: { opacity: 0.35 },
		wall: { opacity: 0.32 },
	},
};

/** What a backend needs to know about a face to colour it. */
export interface LookedAt {
	tone: GlyphTone;
	relevance: GlyphRelevance;
	light: number;
	flat: boolean;
	leaving?: { tone: GlyphTone; relevance: GlyphRelevance; share: number };
	presence?: number;
}

export interface FaceAppearance {
	/** Whole percent of the tone kept against the shade. */
	light: number;
	/** Whole percent of the result replaced by the surface behind. */
	wash: number;
	/** In hundredths. */
	opacity: number;
}

function settled(tone: GlyphTone, relevance: GlyphRelevance, light: number, flat: boolean, look: GlyphLook) {
	const stated = look.relevance[relevance];
	const own = relevance === 'context' ? look.contextTones[tone] : undefined;
	return {
		light: flat ? light : Math.max(0, 100 - (100 - light) * (own?.contrast ?? stated.contrast)),
		wash: (own?.wash ?? stated.wash) * 100,
		opacity: own?.opacity ?? stated.opacity,
	};
}

/** A face as the look shows it; mid-transition, part-way from how it looked before. */
export function faceAppearance(face: LookedAt, look: GlyphLook): FaceAppearance {
	let { light, wash, opacity } = settled(face.tone, face.relevance, face.light, face.flat, look);
	if (face.leaving) {
		const left = settled(face.leaving.tone, face.leaving.relevance, face.light, face.flat, look);
		const share = face.leaving.share;
		light += (left.light - light) * share;
		wash += (left.wash - wash) * share;
		opacity += (left.opacity - opacity) * share;
	}
	opacity *= face.presence ?? 1;
	return { light: Math.round(light), wash: Math.round(wash), opacity: Math.round(opacity * 100) / 100 };
}
