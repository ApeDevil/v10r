/**
 * What a functional glyph is, as data: the semantic source of truth both render backends draw
 * from. Nothing here knows SVG, WebGL or Three.js.
 *
 * A glyph is a list of **features** (a housing, a fan, a ground probe), each a few axis-aligned
 * **solids**. A glyph may **specialise** another (`from`): it inherits that glyph's features and
 * states only what it adds, replaces or removes. Feature ids stay stable down a family, which is
 * what lets a transition match a parent's housing to a child's. A glyph may also place other
 * glyphs as **members** (a split system is an indoor unit and an outdoor unit).
 *
 * Specialisation is a relationship between pictures, not between products: a glyph may reuse
 * another's structure without the two product classes being related. Product classification
 * lives with the caller (a showcase's taxonomy), which names a glyph by id.
 *
 * Units: every glyph fits the same 1 × 1 × 1 cell centred on the origin, right-handed, +Y up,
 * and its picture fits the same frame (`isometric-projection.ts`), so glyphs share one scale
 * like the icons of one set. Solids are axis-aligned on purpose: it keeps the SVG paint order exact.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/** How much a glyph shows: an object, an object with its operating principle, or connected objects. */
export type GlyphLevel = 'G1' | 'G2' | 'G3';

export type GlyphAxis = 'x' | 'y' | 'z';

/**
 * A colour role, resolved to a design token by the backend — never a colour value. Meaning is
 * never carried by tone alone: every role below also has its own shape in the design standard.
 */
export const GLYPH_TONES = [
	'casing',
	'trim',
	'heating-flow',
	'heating-return',
	'refrigerant',
	'brine',
	'air',
	'ground',
	'groundwater',
	'wall',
	'floor',
] as const;
export type GlyphTone = (typeof GLYPH_TONES)[number];

interface SolidPlacement {
	/** Unique inside its feature; stable across a family so transitions can match it. */
	id: string;
	/** Centre, in the glyph's cell. */
	at: Vec3;
	tone: GlyphTone;
}

export interface BoxSolid extends SolidPlacement {
	shape: 'box';
	/** Extent along x, y, z. */
	size: Vec3;
}

export interface CylinderSolid extends SolidPlacement {
	shape: 'cylinder';
	axis: GlyphAxis;
	diameter: number;
	length: number;
}

/** A new solid kind is one more member here and one more entry in `SOLID_FACES` (`glyph-faces.ts`). */
export type GlyphSolid = BoxSolid | CylinderSolid;
export type GlyphShape = GlyphSolid['shape'];

/** One meaningful technical element: what a reader would name when describing the glyph. */
export interface GlyphFeature {
	/** Unique inside its glyph; inherited features keep theirs. */
	id: string;
	/** What the feature stands for (`housing`, `fan`, `ground-probe`), spoken in the accessible name. */
	role: string;
	solids: readonly GlyphSolid[];
	/**
	 * A functional indicator: something the glyph says is happening (air moving, water being drawn
	 * up), not a physical part it has. Indicators are drawn flat, with no shading, so a flow never
	 * reads as a pipe. They are ordinary solids to everything else.
	 */
	indicator?: true;
}

/** Another glyph placed inside this one's cell. Its features arrive as `<member id>/<feature id>`. */
export interface GlyphMember {
	id: string;
	glyph: string;
	at: Vec3;
	/** Uniform scale of the member's own cell; 1 when absent. */
	scale?: number;
}

export interface GlyphDefinition {
	/** Kebab-case, unique in its library. A glyph's identity, not a product class's. */
	id: string;
	level: GlyphLevel;
	/** One sentence a person reads on the specimen sheet: what the picture is meant to say. */
	intent: string;
	/** The glyph this one specialises. */
	from?: string;
	/** Features added, or replacing an inherited feature of the same id. */
	features?: readonly GlyphFeature[];
	/** Inherited feature ids this glyph drops. */
	without?: readonly string[];
	/** Members added, or replacing an inherited member of the same id. */
	members?: readonly GlyphMember[];
}

/** Definitions by id. Order is the order of declaration and never affects a resolved glyph. */
export type GlyphLibrary = ReadonlyMap<string, GlyphDefinition>;

/** The space every glyph must stay inside. */
export const GLYPH_CELL: Vec3 = [1, 1, 1];

export function glyphLibrary(definitions: readonly GlyphDefinition[]): GlyphLibrary {
	return new Map(definitions.map((definition) => [definition.id, definition]));
}

/** A solid's extent along x, y, z, whatever its shape: the box every other rule reasons about. */
export function solidExtent(solid: GlyphSolid): Vec3 {
	if (solid.shape === 'box') return solid.size;
	const { diameter: d, length: l } = solid;
	return solid.axis === 'x' ? [l, d, d] : solid.axis === 'y' ? [d, l, d] : [d, d, l];
}

/** Shorthand for authoring: a box by size and centre. */
export const box = (id: string, size: Vec3, at: Vec3, tone: GlyphTone): BoxSolid => ({
	id,
	shape: 'box',
	size,
	at,
	tone,
});

/** Shorthand for authoring: a cylinder along `axis`, by diameter, length and centre. */
export const cylinder = (
	id: string,
	axis: GlyphAxis,
	diameter: number,
	length: number,
	at: Vec3,
	tone: GlyphTone,
): CylinderSolid => ({ id, shape: 'cylinder', axis, diameter, length, at, tone });

export const feature = (id: string, role: string, solids: readonly GlyphSolid[]): GlyphFeature => ({
	id,
	role,
	solids,
});

/** Authoring shorthand for a feature that is a functional indicator, not a physical part. */
export const indicator = (id: string, role: string, solids: readonly GlyphSolid[]): GlyphFeature => ({
	id,
	role,
	solids,
	indicator: true,
});
