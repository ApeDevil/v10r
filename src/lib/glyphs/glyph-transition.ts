/**
 * Semantic transitions as a pure function of poses and `t`: no backend, no clock, no authored
 * animation per taxonomy edge. Both render backends draw the pose this returns, so they cannot
 * disagree about a transition, and running `t` backwards is the reverse transition.
 *
 * The vocabulary:
 * - **reshape** — a solid present in both poses changes size and place;
 * - **reveal** / **conceal** — a solid in only one pose grows from, or shrinks into, its centre;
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
import type { GlyphLibrary } from './glyph-definition.ts';
import { type GlyphPose, lineageOf, type PoseSolid, placePose, resolveGlyph } from './glyph-pose.ts';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scale3 = (a: Vec3, factor: number): Vec3 => [a[0] * factor, a[1] * factor, a[2] * factor];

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
	const toMembers = resolveGlyph(library, toId).members.filter((member) => isOrSpecialises(member.glyph, fromId));
	return (toKey) => {
		for (const member of toMembers) if (toKey.startsWith(`${member.id}/`)) return toKey.slice(member.id.length + 1);
		if (fromMembers.length > 0) return `${fromMembers[0].id}/${toKey}`;
		return toKey;
	};
}

/** Reshape, reveal and conceal between two poses in one space. `t` 0 is `from`, 1 is `to`. */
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
		if (source && source.shape === target.shape && source.axis === target.axis) {
			remaining.delete(source.key);
			solids.push({ ...target, extent: mix3(source.extent, target.extent, t), at: mix3(source.at, target.at, t) });
		} else if (t > VANISHED) {
			solids.push({ ...target, extent: scale3(target.extent, t) });
		}
	}
	if (t < 1 - VANISHED) {
		for (const source of remaining.values()) solids.push({ ...source, extent: scale3(source.extent, 1 - t) });
	}
	return { solids };
}

/** Where a glyph stands on a stage: its cell's centre in the shared space, and its scale. */
export interface StageSlot {
	origin: Vec3;
	scale: number;
}

export interface UnfoldChild {
	pose: GlyphPose;
	slot: StageSlot;
	continues?: SolidCorrespondence;
}

export interface UnfoldPlan {
	parent: { pose: GlyphPose; slot: StageSlot };
	children: readonly UnfoldChild[];
	/** Where the parent's copy shrinks to; absent, the parent simply becomes its children. */
	recede?: StageSlot;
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
 */
const LAYER_STEP = 1.25;

/**
 * The whole stage at `t`: every child's copy of the parent, part-way to its slot and part-way
 * specialised. `t` 0 draws the parent alone, once; `t` 1 draws the children. Collapse is the
 * same plan sampled from 1 to 0.
 */
export function unfoldFrame(plan: UnfoldPlan, t: number, stages: UnfoldStages = UNFOLD_STAGES): GlyphPose {
	if (t <= 0) return placePose(plan.parent.pose, plan.parent.slot.origin, plan.parent.slot.scale);
	const branch = stage(t, ...stages.branch);
	const distribute = stage(t, ...stages.distribute);
	const specialise = stage(t, ...stages.specialise);
	const travelled = BRANCH_SHARE * branch + (1 - BRANCH_SHARE) * distribute;
	// Layers are let go once every copy has reached its slot, so the settled stage is flat again.
	const layered = t >= 1 ? 0 : LAYER_STEP * (1 - stage(t, Math.min(stages.distribute[1], 0.99), 1));
	const nearer = (origin: Vec3, layers: number): Vec3 => origin.map((value) => value + layers * layered) as Vec3;
	const { parent } = plan;
	const solids: PoseSolid[] = [];
	plan.children.forEach((child, index) => {
		const origin = nearer(mix3(parent.slot.origin, child.slot.origin, travelled), index);
		const scale = mix(parent.slot.scale, child.slot.scale, travelled);
		const blended = blendPoses(parent.pose, child.pose, specialise, child.continues);
		for (const solid of placePose(blended, origin, scale).solids)
			solids.push({ ...solid, key: `${index}:${solid.key}` });
	});
	if (plan.recede && t < 1) {
		const origin = nearer(mix3(parent.slot.origin, plan.recede.origin, distribute), -1);
		const scale = mix(parent.slot.scale, plan.recede.scale, distribute);
		for (const solid of placePose(parent.pose, origin, scale).solids)
			solids.push({ ...solid, key: `recede:${solid.key}` });
	}
	return { solids };
}
