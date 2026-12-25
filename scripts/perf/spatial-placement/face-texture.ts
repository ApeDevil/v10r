/**
 * What the graphics path needs to work out faces, light and colour itself: each shape's corners once, and four numbers
 * four times per solid and picture. The page keeps the pose and the order of see-through solids, which no vertex shader can state.
 */
import type { GlyphFace } from '#lib/glyphs/glyph-faces.ts';
import { facesOf } from '#lib/glyphs/glyph-faces.ts';
import { faceAppearance, GLYPH_LOOK, type LookedAt } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose, PoseSolid } from '#lib/glyphs/glyph-pose.ts';
import type { GlyphPalette } from '#lib/glyphs/glyph-vertices.ts';
import { paintOrder } from '#lib/glyphs/isometric-projection.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

export const TEXTURE_WIDTH = 1024;
/** `at` and flatness; half extent and shading contrast; colour before light and wash; wash and opacity. */
export const TEXELS_PER_SOLID = 4;
/** Corner in a ±1 box and its light; the outline edge a prism's side stands on, its axis, and whether it is one. */
export const TEXELS_PER_CORNER = 2;

const mix = (a: Vec3, b: Vec3, share: number): Vec3 => [
	a[0] + (b[0] - a[0]) * share,
	a[1] + (b[1] - a[1]) * share,
	a[2] + (b[2] - a[2]) * share,
];

const AXIS_NUMBER = { x: 0, y: 1, z: 2 } as const;
/** Which of x, y, z a corner's own (u, v) are, by axis: the handedness of `glyph-faces.ts`. */
const ACROSS = { x: [1, 2], y: [2, 0], z: [0, 1] } as const;

interface Corners {
	first: number;
	count: number;
}

/** The corners of every shape drawn so far, as triangles. A prism whose outline changes gets its place rewritten. */
export class CornerTable {
	data = new Float32Array(TEXTURE_WIDTH * 4 * 4);
	/** Rows of the texture written since the last upload. */
	dirty: [number, number] | undefined;
	#used = 0;
	#places = new Map<string, Corners & { profile?: PoseSolid['profile'] }>();

	of(solid: PoseSolid): Corners {
		const name = solid.shape === 'prism' ? `prism|${solid.key}` : `${solid.shape}|${solid.axis}`;
		const known = this.#places.get(name);
		if (known && known.profile === solid.profile) return known;
		const written = this.#trianglesOf(solid);
		const place =
			known && known.count === written.length / 8
				? { ...known, profile: solid.profile }
				: { first: this.#used, count: written.length / 8, profile: solid.profile };
		if (place.first === this.#used) this.#used += place.count;
		while (this.#used * 8 > this.data.length) {
			const grown = new Float32Array(this.data.length * 2);
			grown.set(this.data);
			this.data = grown;
			this.dirty = [0, 0];
		}
		this.data.set(written, place.first * 8);
		const rowOf = (corner: number) => Math.floor((corner * TEXELS_PER_CORNER) / TEXTURE_WIDTH);
		const [from, to] = [rowOf(place.first), rowOf(place.first + place.count - 1) + 1];
		this.dirty = this.dirty ? [Math.min(this.dirty[0], from), Math.max(this.dirty[1], to)] : [from, to];
		this.#places.set(name, place);
		return place;
	}

	#trianglesOf(solid: PoseSolid): number[] {
		const unit: PoseSolid = { ...solid, extent: [2, 2, 2], at: [0, 0, 0], indicator: undefined, yaw: undefined };
		const [u, v] = ACROSS[solid.axis];
		const written: number[] = [];
		facesOf({ solids: [unit] }).forEach((face: GlyphFace, index) => {
			const side = solid.shape === 'prism' && index >= 2;
			const edge = side ? [0, 1, 2].map((axis) => face.points[1][axis] - face.points[0][axis]) : [0, 0, 0];
			for (let at = 1; at < face.points.length - 1; at++)
				for (const point of [face.points[0], face.points[at], face.points[at + 1]])
					written.push(...point, face.light, edge[u], edge[v], AXIS_NUMBER[solid.axis], side ? 1 : 0);
		});
		return written;
	}
}

function contrastOf(solid: PoseSolid): number {
	const of = ({ tone, relevance }: Pick<LookedAt, 'tone' | 'relevance'>) =>
		(relevance === 'context' ? GLYPH_LOOK.contextTones[tone]?.contrast : undefined) ??
		GLYPH_LOOK.relevance[relevance].contrast;
	const own = of(solid);
	return solid.leaving ? own + (of(solid.leaving) - own) * solid.leaving.share : own;
}

export interface SolidTable {
	/** `TEXELS_PER_SOLID` texels a solid, in the pose's order. */
	solids: Float32Array;
	/** Solid in the upper half, corner in the lower: one number per vertex. */
	stream: Uint32Array;
	/** Whether the stream differs from the picture before. */
	streamChanged: boolean;
	triangles: number;
	solidTriangles: number;
}

/** Turns poses into the numbers above, reusing its arrays from picture to picture. */
export class SolidTables {
	corners = new CornerTable();
	#palette: GlyphPalette;
	#solids = new Float32Array(TEXTURE_WIDTH * 4);
	#stream = new Uint32Array(0);
	#drawn: number[] = [];

	constructor(palette: GlyphPalette) {
		this.#palette = palette;
	}

	of(pose: GlyphPose): SolidTable {
		const { tones } = this.#palette;
		while (pose.solids.length * TEXELS_PER_SOLID * 4 > this.#solids.length)
			this.#solids = new Float32Array(this.#solids.length * 2);
		const opaque: number[] = [];
		const through: number[] = [];
		const corners: Corners[] = [];
		for (const [index, solid] of pose.solids.entries()) {
			const flat = solid.indicator === true;
			const { wash, opacity } = faceAppearance({ ...solid, light: 100, flat }, GLYPH_LOOK);
			corners.push(this.corners.of(solid));
			if (opacity >= 1) opaque.push(index);
			else if (opacity > 0) through.push(index);
			const own = solid.tint ? mix(tones[solid.tone], tones[solid.tint.tone], solid.tint.share) : tones[solid.tone];
			const tone = solid.leaving ? mix(own, tones[solid.leaving.tone], solid.leaving.share) : own;
			const [x, y, z] = solid.extent;
			this.#solids.set(
				[...solid.at, flat ? 1 : 0, x / 2, y / 2, z / 2, contrastOf(solid), ...tone, 0, wash / 100, opacity, 0, 0],
				index * TEXELS_PER_SOLID * 4,
			);
		}
		const ordered = paintOrder({ solids: through.map((index) => pose.solids[index]) }).order.map((at) => through[at]);
		const drawn = [...opaque, ...ordered].flatMap((index) => [index, corners[index].first, corners[index].count]);
		const count = (indices: number[]) => indices.reduce((sum, index) => sum + corners[index].count, 0);
		const [solidVertices, vertices] = [count(opaque), count(opaque) + count(ordered)];
		const streamChanged =
			drawn.length !== this.#drawn.length || drawn.some((value, index) => value !== this.#drawn[index]);
		if (streamChanged) {
			this.#drawn = drawn;
			if (vertices > this.#stream.length) this.#stream = new Uint32Array(Math.ceil(vertices * 1.5));
			let at = 0;
			for (let entry = 0; entry < drawn.length; entry += 3)
				for (let corner = 0; corner < drawn[entry + 2]; corner++)
					this.#stream[at++] = (drawn[entry] << 16) | (drawn[entry + 1] + corner);
		}
		return {
			solids: this.#solids,
			stream: this.#stream,
			streamChanged,
			triangles: vertices / 3,
			solidTriangles: solidVertices / 3,
		};
	}
}
