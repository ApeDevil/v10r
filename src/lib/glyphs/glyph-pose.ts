/**
 * From a definition to a **pose**: the flat list of placed solids a render backend receives.
 *
 * Resolution is deterministic: inherited features keep their order, a replaced feature keeps its
 * inherited position, added features follow in declared order, members come last in declared
 * order. The same library and id always give the same pose, whatever order the library was
 * declared in.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import {
	type FeatureMotion,
	type GlyphAxis,
	type GlyphDefinition,
	type GlyphFeature,
	type GlyphLevel,
	type GlyphLibrary,
	type GlyphMember,
	type GlyphRelevance,
	type GlyphShape,
	type GlyphTint,
	type GlyphTone,
	type ProfilePoint,
	solidExtent,
} from './glyph-definition.ts';

/** Where a resolved feature came from: the glyph that last stated it. */
export interface ResolvedFeature extends GlyphFeature {
	statedBy: string;
}

export interface ResolvedGlyph {
	id: string;
	level: GlyphLevel;
	intent: string;
	/** The chain of specialisation, nearest first; empty for a glyph that specialises nothing. */
	lineage: readonly string[];
	features: readonly ResolvedFeature[];
	members: readonly GlyphMember[];
}

/** One placed solid. `extent` is its size along x, y, z whatever its shape. */
export interface PoseSolid {
	/** `<feature id>/<solid id>`, prefixed by `<member id>/` inside a member: what transitions match on. */
	key: string;
	feature: string;
	shape: GlyphShape;
	/** A cylinder's axis; `y` for shapes without one. */
	axis: GlyphAxis;
	extent: Vec3;
	at: Vec3;
	tone: GlyphTone;
	/** A prism's cross-section. */
	profile?: readonly ProfilePoint[];
	/** How much the solid matters in the glyph it belongs to. */
	relevance: GlyphRelevance;
	/** Set for a functional indicator: drawn flat. */
	indicator?: true;
	/** Set for a solid of a `detail` feature: what a glyph drawn compact leaves out (`glyph-detail.ts`). */
	detail?: true;
	/** The feature (as `feature` spells it) this solid lies inside on purpose. */
	inside?: string;
	/** A tone mixed in for good, as the definition states it (`GlyphSolid.tint`). */
	tint?: GlyphTint;
	/** Mid-transition only: how far a solid that fades (rather than grows) has arrived, 0–1. */
	presence?: number;
	/** Mid-transition only: the tone and relevance this solid is leaving, and how much of them is left (0–1). */
	leaving?: { tone: GlyphTone; relevance: GlyphRelevance; share: number };
	/**
	 * In ambient motion only: the glyph this solid belongs to is turned by `angle` (radians) about
	 * the vertical through `about` (x, z). The solid itself stays where and as it is, so every rule
	 * that reasons about axis-aligned solids still holds; the faces are turned (`glyph-faces.ts`).
	 */
	yaw?: { about: readonly [number, number]; angle: number };
}

/** A feature's motion where the pose puts it: its pivot and travel placed and scaled with its solids. */
export interface PoseMotion {
	/** The feature, as `PoseSolid.feature` spells it. */
	feature: string;
	motion: FeatureMotion;
}

export interface GlyphPose {
	solids: readonly PoseSolid[];
	/** What the pose's features do when at work. A pose at rest carries them; nothing has moved yet. */
	motions?: readonly PoseMotion[];
}

/** Specialisation deeper than this is a mistake long before it is a need. */
export const MAX_LINEAGE = 8;

function definitionOf(library: GlyphLibrary, id: string, askedBy: string): GlyphDefinition {
	const definition = library.get(id);
	if (!definition) throw new Error(`Glyph "${askedBy}" refers to "${id}", which the library does not define`);
	return definition;
}

/** `id` and everything it specialises, nearest first. Throws on a missing glyph or a cycle. */
export function lineageOf(library: GlyphLibrary, id: string): string[] {
	const chain: string[] = [];
	for (let current = definitionOf(library, id, id).from; current; ) {
		if (current === id || chain.includes(current))
			throw new Error(`Glyph "${id}" specialises itself through ${[...chain, current].join(' → ')}`);
		if (chain.length >= MAX_LINEAGE) throw new Error(`Glyph "${id}" specialises more than ${MAX_LINEAGE} glyphs deep`);
		chain.push(current);
		current = definitionOf(library, current, id).from;
	}
	return chain;
}

function upsert<T extends { id: string }>(inherited: readonly T[], stated: readonly T[]): T[] {
	const result = [...inherited];
	for (const item of stated) {
		const index = result.findIndex((existing) => existing.id === item.id);
		if (index < 0) result.push(item);
		else result[index] = item;
	}
	return result;
}

export function resolveGlyph(library: GlyphLibrary, id: string): ResolvedGlyph {
	const lineage = lineageOf(library, id);
	let features: ResolvedFeature[] = [];
	let members: GlyphMember[] = [];
	// Oldest ancestor first, so each glyph in the chain edits what it inherits.
	for (const glyphId of [...lineage].reverse().concat(id)) {
		const definition = definitionOf(library, glyphId, id);
		const dropped = new Set(definition.without ?? []);
		features = upsert(
			features.filter((feature) => !dropped.has(feature.id)),
			(definition.features ?? []).map((feature) => ({ ...feature, statedBy: glyphId })),
		);
		members = upsert(members, definition.members ?? []);
	}
	const own = definitionOf(library, id, id);
	return { id, level: own.level, intent: own.intent, lineage, features, members };
}

const place = (at: Vec3, origin: Vec3, scale: number): Vec3 => [
	at[0] * scale + origin[0],
	at[1] * scale + origin[1],
	at[2] * scale + origin[2],
];

/** A motion moved and scaled with the solids it belongs to. */
const placeMotion = (motion: FeatureMotion, origin: Vec3, scale: number): FeatureMotion =>
	motion.kind === 'rotate'
		? { ...motion, about: place(motion.about, origin, scale) }
		: motion.kind === 'flow'
			? { ...motion, travel: motion.travel * scale }
			: motion;

const withMotions = (solids: PoseSolid[], motions: PoseMotion[]): GlyphPose =>
	motions.length > 0 ? { solids, motions } : { solids };

/** The glyph's solids in its own cell, members flattened in. Throws on a member cycle. */
export function poseOf(library: GlyphLibrary, id: string, within: readonly string[] = []): GlyphPose {
	if (within.includes(id)) throw new Error(`Glyph "${id}" is a member of itself through ${within.join(' → ')}`);
	const glyph = resolveGlyph(library, id);
	const solids: PoseSolid[] = glyph.features.flatMap((feature) =>
		feature.solids.map((solid) => ({
			key: `${feature.id}/${solid.id}`,
			feature: feature.id,
			shape: solid.shape,
			axis: solid.shape === 'box' ? 'y' : solid.axis,
			extent: solidExtent(solid),
			at: solid.at,
			tone: solid.tone,
			...(solid.shape === 'prism' ? { profile: solid.profile } : {}),
			relevance: feature.relevance ?? (feature.indicator ? 'function' : 'subject'),
			...(feature.indicator ? { indicator: true as const } : {}),
			...(feature.detail ? { detail: true as const } : {}),
			...(solid.inside ? { inside: solid.inside } : {}),
			...(solid.tint ? { tint: solid.tint } : {}),
		})),
	);
	const motions: PoseMotion[] = glyph.features.flatMap((feature) =>
		feature.motion ? [{ feature: feature.id, motion: feature.motion }] : [],
	);
	for (const member of glyph.members) {
		const scale = member.scale ?? 1;
		const placed = poseOf(library, member.glyph, [...within, id]);
		for (const { feature, motion } of placed.motions ?? [])
			motions.push({ feature: `${member.id}/${feature}`, motion: placeMotion(motion, member.at, scale) });
		for (const solid of placed.solids) {
			solids.push({
				...solid,
				key: `${member.id}/${solid.key}`,
				feature: `${member.id}/${solid.feature}`,
				...(solid.inside ? { inside: `${member.id}/${solid.inside}` } : {}),
				extent: [solid.extent[0] * scale, solid.extent[1] * scale, solid.extent[2] * scale],
				at: place(solid.at, member.at, scale),
			});
		}
	}
	return withMotions(solids, motions);
}

/**
 * Whether `solid` lies inside `feature` on purpose: stated directly, or through what holds it (a
 * section drawn inside a compressor that stands inside a housing lies inside the housing too).
 * `solids` are the pose's, which say what each feature lies inside.
 */
export function liesInside(solids: readonly PoseSolid[], solid: PoseSolid, feature: string): boolean {
	let at = solid.inside;
	for (let depth = 0; at !== undefined && depth < MAX_LINEAGE; depth++) {
		if (at === feature) return true;
		const holder = at;
		at = solids.find((candidate) => candidate.feature === holder && candidate.inside !== undefined)?.inside;
	}
	return false;
}

/** A pose moved and scaled as a whole: how a stage puts several glyphs into one space. */
export function placePose(pose: GlyphPose, origin: Vec3, scale = 1): GlyphPose {
	return withMotions(
		pose.solids.map((solid) => ({
			...solid,
			extent: [solid.extent[0] * scale, solid.extent[1] * scale, solid.extent[2] * scale],
			at: place(solid.at, origin, scale),
			...(solid.yaw
				? {
						yaw: {
							angle: solid.yaw.angle,
							about: [solid.yaw.about[0] * scale + origin[0], solid.yaw.about[1] * scale + origin[2]] as const,
						},
					}
				: {}),
		})),
		(pose.motions ?? []).map(({ feature, motion }) => ({ feature, motion: placeMotion(motion, origin, scale) })),
	);
}

export interface PoseBounds {
	min: Vec3;
	max: Vec3;
}

export const solidBounds = (solid: PoseSolid): PoseBounds => ({
	min: [solid.at[0] - solid.extent[0] / 2, solid.at[1] - solid.extent[1] / 2, solid.at[2] - solid.extent[2] / 2],
	max: [solid.at[0] + solid.extent[0] / 2, solid.at[1] + solid.extent[1] / 2, solid.at[2] + solid.extent[2] / 2],
});

/**
 * The definitions needed to pose these glyphs and nothing else: the glyphs themselves, what
 * they specialise and what they place as members, in the library's order. What one view of a
 * hierarchy has to send instead of the whole family.
 */
export function glyphsNeeded(library: GlyphLibrary, ids: Iterable<string>): GlyphDefinition[] {
	const needed = new Set<string>();
	const visit = (id: string) => {
		const definition = library.get(id);
		if (!definition || needed.has(id)) return;
		needed.add(id);
		if (definition.from) visit(definition.from);
		for (const member of definition.members ?? []) visit(member.glyph);
	};
	for (const id of ids) visit(id);
	return [...library.values()].filter((definition) => needed.has(definition.id));
}
