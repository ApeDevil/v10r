/**
 * A parcel's route through a small sorting hall: the bounded second exhibit of Adaptive Spatial
 * Rendering (`docs/blueprint/3d/adaptive-spatial-rendering.md`). It is here to show that nothing
 * in the glyph kernel is about products: the state is a **process step**, not a class, there is no
 * taxonomy, and the same definitions, poses, faces, look and transitions draw it as SVG and as
 * WebGL.
 *
 * One hall (`parcel-route`) and one glyph per step that specialises it by placing the parcel.
 * The parcel keeps its feature and solid id in every step, so moving from one step to another is
 * a `blendPoses` of two poses: the parcel travels, the scan beam fades where it stands, and the
 * hall stays put. Nothing about the movement is authored.
 *
 * Tones: the kernel's tone vocabulary was written for heat pumps (`GLYPH_TONES`). The example
 * borrows `heating-flow` as the parcel's accent and `air` for the scan beam; a project that
 * adopts the pattern names its own tones (see the doc's "Adopting it").
 */
import { box, feature, type GlyphDefinition, indicator } from '#lib/glyphs/glyph-definition.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/** Top of the floor slab: everything stands on it. */
const FLOOR = -0.3;

/** The steps of the route, in order: what the reader steps through. */
export const PARCEL_STEPS = ['inbound', 'scanned', 'stored'] as const;
export type ParcelStep = (typeof PARCEL_STEPS)[number];

/** Where the parcel's centre is at each step. */
const PARCEL_AT: Record<ParcelStep, Vec3> = {
	inbound: [-0.36, FLOOR + 0.11, 0],
	scanned: [-0.12, FLOOR + 0.11, 0],
	stored: [0.27, FLOOR + 0.215, 0],
};

const parcel = (step: ParcelStep) =>
	feature('parcel', 'parcel', [box('box', [0.12, 0.1, 0.12], PARCEL_AT[step], 'heating-flow')], {
		relevance: 'function',
	});

const hall: GlyphDefinition = {
	id: 'parcel-route',
	level: 'G2',
	intent: 'A sorting hall in one picture: a conveyor through a scanning gate, and a rack to store on.',
	features: [
		feature('floor', 'hall floor', [box('slab', [0.84, 0.02, 0.44], [0, FLOOR - 0.01, 0], 'floor')], {
			relevance: 'context',
		}),
		feature('conveyor', 'conveyor', [box('belt', [0.5, 0.06, 0.2], [-0.17, FLOOR + 0.03, 0], 'trim')], {
			relevance: 'support',
		}),
		feature('gate', 'scanning gate', [
			box('post-back', [0.04, 0.3, 0.04], [-0.12, FLOOR + 0.15, -0.14], 'casing'),
			box('post-front', [0.04, 0.3, 0.04], [-0.12, FLOOR + 0.15, 0.14], 'casing'),
			box('beam', [0.04, 0.04, 0.32], [-0.12, FLOOR + 0.32, 0], 'casing'),
		]),
		feature('rack', 'storage rack', [
			box('back', [0.26, 0.36, 0.03], [0.27, FLOOR + 0.18, -0.135], 'casing'),
			box('shelf', [0.26, 0.03, 0.24], [0.27, FLOOR + 0.15, 0], 'casing'),
		]),
	],
};

/** One glyph per step: the hall with the parcel where that step has it, and the scan while it is scanned. */
const stepGlyph = (step: ParcelStep): GlyphDefinition => ({
	id: `parcel-${step}`,
	level: 'G2',
	from: 'parcel-route',
	intent: {
		inbound: 'The parcel arrives on the conveyor.',
		scanned: 'The parcel stands in the gate and is scanned.',
		stored: 'The parcel lies on the rack.',
	}[step],
	features: [
		parcel(step),
		...(step === 'scanned'
			? [indicator('scan', 'scan beam', [box('beam', [0.02, 0.12, 0.2], [-0.12, FLOOR + 0.24, 0], 'air')])]
			: []),
	],
});

export const PARCEL_ROUTE_GLYPHS: readonly GlyphDefinition[] = [hall, ...PARCEL_STEPS.map(stepGlyph)];

/** The glyph that draws a step. */
export const parcelStepGlyph = (step: ParcelStep): string => `parcel-${step}`;
