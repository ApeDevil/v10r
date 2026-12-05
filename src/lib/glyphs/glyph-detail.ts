/**
 * How much of a glyph is drawn at the size it is shown: all of it, or without the features its
 * definition marks `detail` (a seam, a display, a gauge), which below a certain size are noise
 * rather than information.
 *
 * It is decided by the size of the square the glyph is drawn in, in CSS pixels, and by nothing
 * else: not by the device, not by how deep a class is, and not by how much a glyph has to say
 * (its level, G1 to G3). What tells a technology from its siblings is never marked `detail`, so
 * a compact glyph says the same thing.
 */
import type { GlyphPose } from './glyph-pose.ts';

export type GlyphDetail = 'compact' | 'full';

/** The side of a glyph's square, in CSS pixels, below which it is drawn compact. */
export const COMPACT_BELOW = 72;

/**
 * How far past the threshold a size must go before a glyph that is already shown changes: a
 * stage resized around 72 px would otherwise switch its detail on and off with every pixel.
 */
export const DETAIL_HOLD = 6;

/** The detail for a glyph `side` CSS pixels across; `held` is what it is drawn with now, if it is on show. */
export function detailAt(side: number, held?: GlyphDetail): GlyphDetail {
	if (held === 'full') return side < COMPACT_BELOW - DETAIL_HOLD ? 'compact' : 'full';
	if (held === 'compact') return side >= COMPACT_BELOW + DETAIL_HOLD ? 'full' : 'compact';
	return side < COMPACT_BELOW ? 'compact' : 'full';
}

/** The pose at that detail: one resolved list of solids, which both render backends then draw. */
export const atDetail = (pose: GlyphPose, detail: GlyphDetail): GlyphPose =>
	detail === 'full' ? pose : { ...pose, solids: pose.solids.filter((solid) => !solid.detail) };
