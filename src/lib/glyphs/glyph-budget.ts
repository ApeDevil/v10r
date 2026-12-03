/**
 * What a glyph may cost, by level. Provisional gates from the Phase 0 measurements
 * (docs/blueprint/3d/product-browser.md): tight enough to keep glyphs icons, loose enough for
 * a connected arrangement.
 */
import type { GlyphLevel } from './glyph-definition.ts';

export interface GlyphBudget {
	triangles: number;
	solids: number;
}

export const GLYPH_BUDGETS: Record<GlyphLevel, GlyphBudget> = {
	G1: { triangles: 400, solids: 12 },
	G2: { triangles: 1000, solids: 28 },
	G3: { triangles: 2500, solids: 64 },
};

/** Compressed bytes one glyph may add to a page: its SVG, and its definition. */
export const GLYPH_TRANSFER_BUDGET = { svgBytes: 4096, definitionBytes: 1536 } as const;
