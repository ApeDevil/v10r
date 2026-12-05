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
 * Solids never pass through each other, with one stated exception: a solid may lie `inside` a
 * feature (a pipe within the wall it crosses). A connection that crosses something is authored as
 * the stretch before, the stretch inside and the stretch after, so each has an exact paint order.
 *
 * Units: every glyph fits the same 1 × 1 × 1 cell centred on the origin, right-handed, +Y up,
 * and its picture fits the same frame (`isometric-projection.ts`), so glyphs share one scale
 * like the icons of one set. Solids are axis-aligned on purpose: it keeps the SVG paint order exact.
 *
 * Four things about a feature are stated apart, because they change independently:
 * what it **is** (`id`, `role`: a wall stays a wall), what **kind of colour** it has (`tone`),
 * whether it is a thing or a sign of something happening (`indicator`), and how much it
 * **matters in this glyph** (`relevance`). How relevance looks (opacity, shading) is not stated
 * here at all: that is a look (`glyph-look.ts`), applied by the render backends.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/**
 * How much a glyph shows: an object, an object with its operating principle, connected objects,
 * or (`G4`) the workings of a technology: what is inside its housing. A G4 glyph is never a
 * navigation picture; it is what a technology explainer (`#lib/explainers/`) opens.
 */
export type GlyphLevel = 'G1' | 'G2' | 'G3' | 'G4';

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

/**
 * How much a feature matters in the glyph that shows it, most first. It is a statement about
 * one picture, never about a kind of object: a wall is `context` beside a heat pump and would be
 * the `subject` of a glyph about walls. A glyph that specialises another restates a feature
 * under the same id to say it matters differently there.
 *
 * - `function`: what tells this technology from its siblings (a refrigerant circuit, a flow);
 * - `subject`: the equipment itself;
 * - `support`: parts that help read the equipment (feet, brackets);
 * - `context`: where it stands (ground, wall, floor).
 */
export const GLYPH_RELEVANCES = ['function', 'subject', 'support', 'context'] as const;
export type GlyphRelevance = (typeof GLYPH_RELEVANCES)[number];

interface SolidPlacement {
	/** Unique inside its feature; stable across a family so transitions can match it. */
	id: string;
	/** Centre, in the glyph's cell. */
	at: Vec3;
	tone: GlyphTone;
	/**
	 * The feature of the same glyph this solid lies inside on purpose: the stretch of a pipe within
	 * the wall it crosses, or within the ground it enters. Solids may not share volume otherwise
	 * (`glyph-validation.ts`), and this one must lie wholly inside a solid of that feature. It is
	 * painted before what holds it, so it shows through a see-through wall and not through a solid one.
	 */
	inside?: string;
	/**
	 * A second tone mixed into `tone` for good, by `share` (0–1): a convention the picture states,
	 * such as refrigerant drawn warmer on the side of a circuit that is hot. It never names a
	 * substance of its own; `tone` still says what the solid is.
	 */
	tint?: GlyphTint;
}

export interface GlyphTint {
	tone: GlyphTone;
	share: number;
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

/** A point of a prism's cross-section, each coordinate from −1 to 1 of the solid's half size. */
export type ProfilePoint = readonly [number, number];

/**
 * A box with a shaped cross-section: a convex outline pushed straight along one axis. One solid
 * kind for a chamfered housing, a wedge, a fan blade and an arrow head, and still a convex,
 * axis-aligned solid inside its `size`, so paint order, validation and budgets treat it as a box.
 *
 * The outline is counter-clockwise seen from the positive end of `axis`, in the two other axes
 * taken in cyclic order: (y, z) for `x`, (z, x) for `y`, (x, y) for `z`.
 */
export interface PrismSolid extends SolidPlacement {
	shape: 'prism';
	axis: GlyphAxis;
	/** Extent along x, y, z: the box the outline is stretched over. */
	size: Vec3;
	profile: readonly ProfilePoint[];
}

/** A new solid kind is one more member here and one more entry in `SOLID_FACES` (`glyph-faces.ts`). */
export type GlyphSolid = BoxSolid | CylinderSolid | PrismSolid;
export type GlyphShape = GlyphSolid['shape'];

/** A direction along an axis: where a flow is heading. */
export type FlowHeading = `${'+' | '-'}${GlyphAxis}`;

/**
 * How a feature moves when the technology it stands for is at work. It says what the feature
 * does, never when it is shown doing it: a fan is a rotating part while it stands still on a
 * small screen, off screen or with motion switched off. When and for how long is a policy
 * (`motion-schedule.ts`); the arithmetic is `glyph-motion.ts`.
 *
 * A motion is stated once on the feature that has it and travels with that feature: a glyph that
 * specialises another inherits it, restates the feature to change it, and drops it with the
 * feature. `period` is the seconds one cycle takes at the feature's own pace.
 *
 * - `rotate`: the feature's solids turn about `axis` through `about`, counter-clockwise seen
 *   from the axis's positive end. Its prisms and cylinders must lie along that axis, so a turned
 *   solid is still an axis-aligned solid. `fold` is how many times the picture repeats in a turn.
 * - `flow`: the feature's solids travel `travel` along a heading, fade out, and arrive again from
 *   behind. With several headings the solids are shared out among them in order, in equal
 *   shares, and the shares take turns: that is what reads as a stream and as a circulation.
 * - `pulse`: the feature dims by `depth` (0–1) and comes back.
 */
export type FeatureMotion =
	| { kind: 'rotate'; axis: GlyphAxis; about: Vec3; period: number; fold?: number }
	| { kind: 'flow'; along: readonly FlowHeading[]; travel: number; period: number }
	| { kind: 'pulse'; depth: number; period: number };
export type MotionKind = FeatureMotion['kind'];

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
	/** How much the feature matters in this glyph; `subject` when absent, `function` for an indicator. */
	relevance?: GlyphRelevance;
	/**
	 * A refinement (a seam, feet, a gauge) that a glyph drawn small leaves out (`glyph-detail.ts`):
	 * the glyph still says the same thing without it. One definition, two amounts of detail.
	 */
	detail?: true;
	/** What the feature does when the technology is at work; a feature without one stands still. */
	motion?: FeatureMotion;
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
	if (solid.shape !== 'cylinder') return solid.size;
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

/** Shorthand for authoring: a convex outline (see `PrismSolid`) stretched over `size` along `axis`. */
export const prism = (
	id: string,
	axis: GlyphAxis,
	profile: readonly ProfilePoint[],
	size: Vec3,
	at: Vec3,
	tone: GlyphTone,
): PrismSolid => ({ id, shape: 'prism', axis, profile, size, at, tone });

const ACROSS: Record<GlyphAxis, readonly [number, number]> = { x: [1, 2], y: [2, 0], z: [0, 1] };

/** A box whose four edges along `axis` are cut off by `cut` (cell units): a housing, not a crate. */
export function chamfered(id: string, axis: GlyphAxis, cut: number, size: Vec3, at: Vec3, tone: GlyphTone): PrismSolid {
	const [u, v] = ACROSS[axis].map((index) => Math.round(1000 * (1 - Math.min(0.9, (2 * cut) / size[index]))) / 1000);
	return prism(
		id,
		axis,
		[
			[1, -v],
			[1, v],
			[u, 1],
			[-u, 1],
			[-1, v],
			[-1, -v],
			[-u, -1],
			[u, -1],
		],
		size,
		at,
		tone,
	);
}

export const feature = (
	id: string,
	role: string,
	solids: readonly GlyphSolid[],
	stated: Pick<GlyphFeature, 'relevance' | 'detail' | 'motion'> = {},
): GlyphFeature => ({ id, role, solids, ...stated });

/** Authoring shorthand for a feature that is a functional indicator, not a physical part. */
export const indicator = (
	id: string,
	role: string,
	solids: readonly GlyphSolid[],
	stated: Pick<GlyphFeature, 'relevance' | 'detail' | 'motion'> = {},
): GlyphFeature => ({ id, role, solids, indicator: true, ...stated });
