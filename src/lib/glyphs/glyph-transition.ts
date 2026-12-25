/**
 * Semantic transitions as a pure function of poses and `t`: no backend, no clock, no authored
 * animation per taxonomy edge. Both render backends draw the pose this returns, so they cannot
 * disagree about a transition, and running `t` backwards is the reverse transition.
 *
 * The vocabulary:
 * - **reshape** — a solid present in both poses changes size and place;
 * - **reveal** / **conceal** — a solid in only one pose fades in, or out, where it lies, while
 *   every solid the two poses share stays solid and travels;
 * - **unfold** / **collapse** — a parent pose is copied once per child; each copy travels to its
 *   slot and specialises on the way;
 * - **recede** — one more copy of the parent shrinks towards where the breadcrumb is, so
 *   unfolding reads as "kinds of this", not as a machine splitting.
 *
 * An unfold has three overlapping stages — branch, distribute, specialise — on one continuous
 * `t`. Specialising late is deliberate: the copies have separated before the solids that differ
 * (a ground slab, a second unit) appear, which is when solids would otherwise pass through each
 * other and the SVG paint order would have no answer.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphLibrary, ProfilePoint } from './glyph-definition.ts';
import { oscillated } from './glyph-motion.ts';
import { type GlyphPose, lineageOf, type PoseSolid, placePose, resolveGlyph } from './glyph-pose.ts';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const mixProfile = (a: readonly ProfilePoint[], b: readonly ProfilePoint[], t: number): ProfilePoint[] =>
	b.map(([u, v], index) => [mix(a[index][0], u, t), mix(a[index][1], v, t)]);

/** Smoothstep on the part of `t` between `start` and `end`. */
export function stage(t: number, start: number, end: number): number {
	const local = Math.min(1, Math.max(0, (t - start) / (end - start)));
	return local * local * (3 - 2 * local);
}

/** Below this share of its size a revealed or concealed solid is not drawn at all. */
const VANISHED = 0.02;

/**
 * Which solid of the `from` pose each solid of the `to` pose continues, by key. Absent keys are
 * revealed; `from` solids nobody continues are concealed.
 */
export type SolidCorrespondence = (toKey: string) => string | undefined;

export const sameKey: SolidCorrespondence = (key) => key;

/**
 * How a glyph's solids continue another's when one of them places the other as a member: a
 * split system's `indoor/housing/shell` is the indoor unit's `housing/shell`. Without this, a
 * system unfolding into its own units would cross-fade instead of travelling.
 */
export function glyphCorrespondence(library: GlyphLibrary, fromId: string, toId: string): SolidCorrespondence {
	const isOrSpecialises = (glyph: string, ancestor: string) =>
		glyph === ancestor || lineageOf(library, glyph).includes(ancestor);
	const fromMembers = resolveGlyph(library, fromId).members.filter((member) => isOrSpecialises(toId, member.glyph));
	const members = resolveGlyph(library, toId).members;
	const specialising = members.filter((member) => isOrSpecialises(member.glyph, fromId));
	// No member is a kind of `from`: the first that shares an ancestor with it carries on what the
	// two have in common (a housing, its pipes), so an outdoor unit becomes the indoor one it turns into.
	const ancestry = new Set([fromId, ...lineageOf(library, fromId)]);
	const related = members.filter((member) =>
		[member.glyph, ...lineageOf(library, member.glyph)].some((glyph) => ancestry.has(glyph)),
	);
	const toMembers = specialising.length > 0 ? specialising : related.slice(0, 1);
	return (toKey) => {
		for (const member of toMembers) if (toKey.startsWith(`${member.id}/`)) return toKey.slice(member.id.length + 1);
		if (fromMembers.length > 0) return `${fromMembers[0].id}/${toKey}`;
		return toKey;
	};
}

/**
 * A solid that is only part-way there fades where it lies. It does not grow from its centre:
 * a display growing on a housing that is itself travelling read as parts being assembled, and a
 * fan shrinking blade by blade as a machine falling apart.
 */
const partly = (solid: PoseSolid, share: number): PoseSolid => (share >= 1 ? solid : { ...solid, presence: share });

const equal3 = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Two solids of one shape with the same outline, size and place. */
const standsAs = (source: PoseSolid, target: PoseSolid): boolean =>
	source.profile === target.profile && equal3(source.extent, target.extent) && equal3(source.at, target.at);

/**
 * Reshape, reveal and conceal between two poses in one space. `t` 0 is `from`, 1 is `to`.
 * A solid that is the same in both is the `to` pose's own object at every `t`, so a backend can tell
 * by identity that there is nothing of it to draw again.
 */
export function blendPoses(
	from: GlyphPose,
	to: GlyphPose,
	t: number,
	continues: SolidCorrespondence = sameKey,
): GlyphPose {
	const remaining = new Map(from.solids.map((solid) => [solid.key, solid]));
	const solids: PoseSolid[] = [];
	for (const target of to.solids) {
		const sourceKey = continues(target.key);
		const source = sourceKey === undefined ? undefined : remaining.get(sourceKey);
		// A solid cannot morph into another shape: the old one is concealed, the new one revealed.
		if (
			source &&
			source.shape === target.shape &&
			source.axis === target.axis &&
			source.profile?.length === target.profile?.length
		) {
			remaining.delete(source.key);
			const restated = source.tone !== target.tone || source.relevance !== target.relevance;
			if (!restated && standsAs(source, target)) {
				solids.push(target);
				continue;
			}
			solids.push({
				...target,
				extent: mix3(source.extent, target.extent, t),
				at: mix3(source.at, target.at, t),
				...(source.profile && target.profile && source.profile !== target.profile
					? { profile: mixProfile(source.profile, target.profile, t) }
					: {}),
				...(restated && t < 1 ? { leaving: { tone: source.tone, relevance: source.relevance, share: 1 - t } } : {}),
			});
		} else if (t > VANISHED) {
			solids.push(partly(target, t));
		}
	}
	if (t < 1 - VANISHED) {
		for (const source of remaining.values()) solids.push(partly(source, 1 - t));
	}
	return { solids };
}

/** Where a glyph stands on a stage: its cell's centre in the shared space, and its scale. */
export interface StageSlot {
	origin: Vec3;
	scale: number;
}

/** One glyph standing on a stage. */
export interface LayoutItem {
	/** What the glyph stands for here (a product class id): the identity transitions match on. */
	key: string;
	pose: GlyphPose;
	slot: StageSlot;
	/**
	 * The item this one unfolds out of when it appears and folds back into when it leaves, with
	 * how its solids continue that item's.
	 */
	emerges?: { from: string; continues?: SolidCorrespondence };
	/**
	 * Ambient motion: the glyph is turned by this angle (radians) about its own vertical axis, where
	 * it stands. Only a layout at rest is turned; `layoutFrame` moves glyphs in the fixed view.
	 */
	yaw?: number;
}

/** Which glyphs stand where: one state of a stage at rest. */
export interface GlyphLayout {
	items: readonly LayoutItem[];
}

/** When each stage of an unfold runs, as a window on `t`. */
export interface UnfoldStages {
	branch: readonly [number, number];
	distribute: readonly [number, number];
	specialise: readonly [number, number];
}

/** The stage windows on `t`, overlapping so the motion never visibly stops between them. */
export const UNFOLD_STAGES: UnfoldStages = {
	branch: [0, 0.4],
	distribute: [0.1, 0.8],
	specialise: [0.45, 1],
};

/** How far apart the copies have moved, as a share of the way, when branching ends. */
const BRANCH_SHARE = 0.18;

/**
 * How far each copy stands nearer the camera than the copy before it while they still overlap
 * in the picture. The view has no perspective, so the step cannot be seen; it only makes "this
 * copy is in front of that one" true, where copies sharing one depth would pass through each
 * other. More than a cell, so the paint-order rule separates any two copies on every axis.
 * A view that turns must not turn during a transition, or the step shows.
 */
const LAYER_STEP = 1.25;

/**
 * One glyph of a stage at one moment: its pose in its own cell, and where the cell stands. A glyph
 * that only travels keeps its pose from frame to frame, the object itself included.
 */
export interface PlacedGlyph {
	/** The layout item's key. */
	key: string;
	pose: GlyphPose;
	slot: StageSlot;
	/** Glyphs that overlap in the picture are on different layers; the higher one is in front. */
	layer: number;
}

/** Placed glyphs as one pose in the stage's space. Solid keys are `<glyph key>|<solid key>`. */
export const posedTogether = (glyphs: readonly PlacedGlyph[]): GlyphPose => ({
	solids: glyphs.flatMap(({ key, pose, slot }) =>
		placePose(pose, slot.origin, slot.scale).solids.map((solid) => ({ ...solid, key: `${key}|${solid.key}` })),
	),
});

/** A layout at rest, glyph by glyph. */
export const layoutGlyphs = (layout: GlyphLayout): PlacedGlyph[] =>
	layout.items.map(({ key, pose, slot, yaw }) => ({ key, pose: oscillated(pose, [0, 0], yaw ?? 0), slot, layer: 0 }));

/** A layout at rest as one pose. */
export const layoutPose = (layout: GlyphLayout): GlyphPose => posedTogether(layoutGlyphs(layout));

/** The stage part-way from one layout to another, as one pose. */
export const layoutFrame = (from: GlyphLayout, to: GlyphLayout, t: number, stages?: UnfoldStages): GlyphPose =>
	posedTogether(layoutGlyphsBetween(from, to, t, stages));

/** A glyph appearing or leaving where it stands. */
const shrunk = ({ key, pose, slot }: LayoutItem, share: number): PlacedGlyph => ({
	key,
	pose,
	slot: { origin: slot.origin, scale: slot.scale * share },
	layer: 0,
});

/**
 * The stage part-way from one layout to another, glyph by glyph: a pure function of the two and `t`, so any
 * moment can be asked for in any order, a transition can be scrubbed or reversed, and nothing
 * is authored per pair of glyphs.
 *
 * - An item in both layouts travels from its old slot to its new one.
 * - An item that appears and `emerges` from an item of the old layout **unfolds** out of it in
 *   three overlapping stages: a copy of that item branches off, travels to the new slot and
 *   specialises into the new glyph. The item it came from, if it stays, is the copy that recedes.
 * - The other way round is a **collapse**: the same unfold, sampled backwards.
 * - Anything else is revealed from nothing or concealed into nothing.
 */
export function layoutGlyphsBetween(
	from: GlyphLayout,
	to: GlyphLayout,
	t: number,
	stages: UnfoldStages = UNFOLD_STAGES,
): PlacedGlyph[] {
	if (t <= 0) return layoutGlyphs(from);
	if (t >= 1) return layoutGlyphs(to);
	const before = new Map(from.items.map((item) => [item.key, item]));
	const after = new Map(to.items.map((item) => [item.key, item]));
	const unfoldsFrom = (item: LayoutItem, others: Map<string, LayoutItem>, own: Map<string, LayoutItem>) =>
		!own.has(item.key) && item.emerges !== undefined && others.has(item.emerges.from);
	const unfolds = to.items.some((item) => unfoldsFrom(item, before, before));
	const collapses = from.items.some((item) => unfoldsFrom(item, after, after));
	if (collapses && !unfolds) return layoutGlyphsBetween(to, from, 1 - t, stages);

	const branch = stage(t, ...stages.branch);
	const distribute = stage(t, ...stages.distribute);
	const specialise = stage(t, ...stages.specialise);
	const travelled = BRANCH_SHARE * branch + (1 - BRANCH_SHARE) * distribute;
	// Layers are let go once every copy has reached its slot, so the settled stage is flat again.
	const layered = LAYER_STEP * (1 - stage(t, Math.min(stages.distribute[1], 0.99), 1));
	const nearer = ({ origin, scale }: StageSlot, layer: number): StageSlot => ({
		origin: origin.map((value) => value + layer * layered) as Vec3,
		scale,
	});
	const between = (a: StageSlot, b: StageSlot, share: number): StageSlot => ({
		origin: mix3(a.origin, b.origin, share),
		scale: mix(a.scale, b.scale, share),
	});

	const glyphs: PlacedGlyph[] = [];
	const unfolded = new Map<string, number>();
	for (const item of to.items) {
		const same = before.get(item.key);
		const source = item.emerges ? before.get(item.emerges.from) : undefined;
		if (same) {
			const slot = between(same.slot, item.slot, distribute);
			// An item that others unfold out of steps back behind its copies.
			const spawns = to.items.some((other) => other.emerges?.from === item.key && !before.has(other.key));
			const pose = same.pose === item.pose ? item.pose : blendPoses(same.pose, item.pose, specialise);
			const layer = spawns ? -1 : 0;
			glyphs.push({ key: item.key, pose, slot: nearer(slot, layer), layer });
		} else if (source) {
			const index = unfolded.get(source.key) ?? 0;
			unfolded.set(source.key, index + 1);
			const slot = between(source.slot, item.slot, travelled);
			const pose = blendPoses(source.pose, item.pose, specialise, item.emerges?.continues);
			glyphs.push({ key: item.key, pose, slot: nearer(slot, index), layer: index });
		} else {
			const shown = stage(t, stages.specialise[0], 1);
			if (shown > VANISHED) glyphs.push(shrunk(item, shown));
		}
	}
	for (const item of from.items) {
		if (after.has(item.key)) continue;
		// An item that became its copies is already on the stage as them.
		if (to.items.some((other) => other.emerges?.from === item.key)) continue;
		const left = 1 - stage(t, 0, stages.branch[1]);
		if (left > VANISHED) glyphs.push(shrunk(item, left));
	}
	return glyphs;
}
