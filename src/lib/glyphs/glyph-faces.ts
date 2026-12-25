/**
 * Solids to flat faces: the only geometry either render backend reads, so the two cannot show
 * different shapes. Deliberately small — convex, axis-aligned solids with planar faces — and
 * not a geometry engine: anything needing booleans or curves belongs to `#lib/asset-production`.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphAxis, GlyphRelevance, GlyphShape, GlyphTone } from './glyph-definition.ts';
import type { GlyphPose, PoseSolid } from './glyph-pose.ts';
import { faceLight } from './glyph-shading.ts';

export interface GlyphFace {
	/** Planar, convex, counter-clockwise seen from outside. */
	points: readonly Vec3[];
	/** Unit, outward. */
	normal: Vec3;
	tone: GlyphTone;
	/** Percent of its tone the face keeps under the fixed light, before a look softens or sharpens it. */
	light: number;
	relevance: GlyphRelevance;
	/** An indicator's faces are never shaded, whatever the look. */
	flat: boolean;
	/** A tone mixed in for good (`GlyphSolid.tint`). */
	tint?: PoseSolid['tint'];
	/** Mid-transition only: the tone the solid is leaving and its remaining share (0–1). */
	leaving?: PoseSolid['leaving'];
	/** Mid-transition only: the share of its opacity a fading solid has. */
	presence?: number;
	/** Index of the solid in the pose it came from. */
	solid: number;
}

/** An indicator is not lit: every face keeps its whole tone. */
const INDICATOR_LIGHT = 100;

/** Sides of a cylinder. Sixteen reads as round at 160 px and costs 60 triangles. */
export const CYLINDER_SIDES = 16;

/** A face in the solid's own frame, before it is scaled by the half extent and moved to `at`. */
interface LocalFace {
	points: Vec3[];
	normal: Vec3;
}

/** A face whose normal, and so its light, is the same on every solid of its shape. */
interface LitLocalFace extends LocalFace {
	light: number;
}

const lit = (faces: LocalFace[]): LitLocalFace[] => faces.map((face) => ({ ...face, light: faceLight(face.normal) }));

const BOX_FACES = lit([
	{
		normal: [1, 0, 0],
		points: [
			[1, -1, 1],
			[1, -1, -1],
			[1, 1, -1],
			[1, 1, 1],
		],
	},
	{
		normal: [-1, 0, 0],
		points: [
			[-1, -1, -1],
			[-1, -1, 1],
			[-1, 1, 1],
			[-1, 1, -1],
		],
	},
	{
		normal: [0, 1, 0],
		points: [
			[-1, 1, 1],
			[1, 1, 1],
			[1, 1, -1],
			[-1, 1, -1],
		],
	},
	{
		normal: [0, -1, 0],
		points: [
			[-1, -1, -1],
			[1, -1, -1],
			[1, -1, 1],
			[-1, -1, 1],
		],
	},
	{
		normal: [0, 0, 1],
		points: [
			[-1, -1, 1],
			[1, -1, 1],
			[1, 1, 1],
			[-1, 1, 1],
		],
	},
	{
		normal: [0, 0, -1],
		points: [
			[1, -1, -1],
			[-1, -1, -1],
			[-1, 1, -1],
			[1, 1, -1],
		],
	},
]);

/** Where a cylinder's own (radial u, along, radial v) lands in x, y, z, keeping handedness. */
const AXIS_FRAME: Record<GlyphAxis, (u: number, along: number, v: number) => Vec3> = {
	y: (u, along, v) => [v, along, u],
	x: (u, along, v) => [along, u, v],
	z: (u, along, v) => [u, v, along],
};

function cylinderFaces(axis: GlyphAxis): LocalFace[] {
	const frame = AXIS_FRAME[axis];
	const ring = Array.from({ length: CYLINDER_SIDES }, (_, index) => {
		const angle = (index / CYLINDER_SIDES) * Math.PI * 2;
		return [Math.cos(angle), Math.sin(angle)] as const;
	});
	const faces: LocalFace[] = [
		{ normal: frame(0, 1, 0), points: ring.map(([u, v]) => frame(u, 1, v)) },
		{ normal: frame(0, -1, 0), points: [...ring].reverse().map(([u, v]) => frame(u, -1, v)) },
	];
	for (let index = 0; index < CYLINDER_SIDES; index++) {
		const [u0, v0] = ring[index];
		const [u1, v1] = ring[(index + 1) % CYLINDER_SIDES];
		const middle = ((index + 0.5) / CYLINDER_SIDES) * Math.PI * 2;
		faces.push({
			normal: frame(Math.cos(middle), 0, Math.sin(middle)),
			points: [frame(u0, -1, v0), frame(u1, -1, v1), frame(u1, 1, v1), frame(u0, 1, v0)],
		});
	}
	return faces;
}

const CYLINDER_FACES: Record<GlyphAxis, LitLocalFace[]> = {
	x: lit(cylinderFaces('x')),
	y: lit(cylinderFaces('y')),
	z: lit(cylinderFaces('z')),
};

/**
 * A prism's faces: two caps and one side per outline edge. A side's normal depends on the
 * solid's proportions, so these are made per solid, not once per shape.
 */
function prismFaces(solid: PoseSolid): LocalFace[] {
	const frame = AXIS_FRAME[solid.axis];
	const outline = solid.profile ?? [];
	// Half sizes across the axis, in the outline's own (u, v) order.
	const [hu, , hv] = { x: [1, 0, 2], y: [2, 1, 0], z: [0, 2, 1] }[solid.axis].map((index) => solid.extent[index] / 2);
	const faces: LocalFace[] = [
		{ normal: frame(0, 1, 0), points: outline.map(([u, v]) => frame(u, 1, v)) },
		{ normal: frame(0, -1, 0), points: [...outline].reverse().map(([u, v]) => frame(u, -1, v)) },
	];
	outline.forEach(([u0, v0], index) => {
		const [u1, v1] = outline[(index + 1) % outline.length];
		const [nu, nv] = [(v1 - v0) * hv, -(u1 - u0) * hu];
		const length = Math.hypot(nu, nv) || 1;
		faces.push({
			normal: frame(nu / length, 0, nv / length),
			points: [frame(u0, -1, v0), frame(u1, -1, v1), frame(u1, 1, v1), frame(u0, 1, v0)],
		});
	});
	return faces;
}

/** Each shape's faces in a ±1 box. A new solid kind adds its entry here and nothing downstream changes. */
const SOLID_FACES: Record<GlyphShape, (solid: PoseSolid) => readonly LitLocalFace[]> = {
	box: () => BOX_FACES,
	cylinder: (solid) => CYLINDER_FACES[solid.axis],
	prism: (solid) => lit(prismFaces(solid)),
};

/** A point turned about the vertical through (`ax`, `az`). */
const turnedAbout = ([x, y, z]: Vec3, ax: number, az: number, cos: number, sin: number): Vec3 => [
	ax + (x - ax) * cos + (z - az) * sin,
	y,
	az - (x - ax) * sin + (z - az) * cos,
];

/**
 * The pose's faces, solid by solid. `keeps` is asked with each outward normal before any point is
 * placed, so a view that drops the faces turned away from it does not pay for them.
 */
export function facesOf(pose: GlyphPose, keeps?: (normal: Vec3) => boolean): GlyphFace[] {
	const faces: GlyphFace[] = [];
	for (let index = 0; index < pose.solids.length; index++) addSolidFaces(faces, pose.solids[index], index, keeps);
	return faces;
}

/** Adds one solid's faces to `faces`; `index` is its place in the pose. */
export function addSolidFaces(faces: GlyphFace[], solid: PoseSolid, index: number, keeps?: (normal: Vec3) => boolean) {
	const [hx, hy, hz] = [solid.extent[0] / 2, solid.extent[1] / 2, solid.extent[2] / 2];
	const [ox, oy, oz] = solid.at;
	// A glyph in ambient motion is turned as a whole about a vertical line. Its light turns with
	// it: a face keeps its brightness, so a turning glyph changes outline and nothing else.
	const yaw = solid.yaw;
	const [cos, sin] = yaw ? [Math.cos(yaw.angle), Math.sin(yaw.angle)] : [1, 0];
	for (const face of SOLID_FACES[solid.shape](solid)) {
		const normal = yaw ? turnedAbout(face.normal, 0, 0, cos, sin) : face.normal;
		if (keeps && !keeps(normal)) continue;
		const points: Vec3[] = [];
		for (const local of face.points) {
			const point: Vec3 = [local[0] * hx + ox, local[1] * hy + oy, local[2] * hz + oz];
			points.push(yaw ? turnedAbout(point, yaw.about[0], yaw.about[1], cos, sin) : point);
		}
		faces.push({
			points,
			normal,
			tone: solid.tone,
			light: solid.indicator ? INDICATOR_LIGHT : face.light,
			relevance: solid.relevance,
			flat: solid.indicator === true,
			tint: solid.tint,
			leaving: solid.leaving,
			presence: solid.presence,
			solid: index,
		});
	}
}

/** Triangles a backend draws for these faces: a convex polygon of n points fans into n − 2. */
export const triangleCount = (faces: readonly GlyphFace[]): number =>
	faces.reduce((count, face) => count + face.points.length - 2, 0);
