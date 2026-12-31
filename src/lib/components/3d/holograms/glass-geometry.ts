import { BufferAttribute, BufferGeometry } from 'three';
import type { Hologram, HologramPoint } from '#lib/holograms/hologram-talk.ts';
import { bevelOf } from '#lib/holograms/slab-lines.ts';

const CORNER_STEPS = 5;
const BEVEL_STEPS = 4;

interface RimPoint {
	corner: readonly [x: number, y: number];
	out: readonly [x: number, y: number];
}

const rimOf = (): RimPoint[] =>
	[
		[-1, 1, Math.PI],
		[1, 1, Math.PI / 2],
		[1, -1, 0],
		[-1, -1, -Math.PI / 2],
	].flatMap(([x, y, from]) =>
		Array.from({ length: CORNER_STEPS + 1 }, (_, i): RimPoint => {
			const angle = from - (i / CORNER_STEPS) * (Math.PI / 2);
			return { corner: [x, y], out: [Math.cos(angle), Math.sin(angle)] };
		}),
	);

/** All slabs as one mesh of rounded glass bodies whose edges are bent in every direction. */
export function glassGeometry(holograms: readonly Hologram[]): BufferGeometry {
	const position: number[] = [];
	const normal: number[] = [];
	const face: number[] = [];
	const look: number[] = [];
	const index: number[] = [];
	const rim = rimOf();
	for (const [row, { shape }] of holograms.entries()) {
		if (shape.kind !== 'slab') continue;
		const [w, h, d] = shape.size;
		const radius = shape.radius;
		const bevel = bevelOf(shape);
		const body = shape.lit ? 2 : shape.lattice ? 1 : 0;
		const add = (p: HologramPoint, n: HologramPoint, f: readonly number[], bend: number) => {
			position.push(...p);
			normal.push(...n);
			face.push(...f);
			look.push(row, body, bend, d / 2);
			return position.length / 3 - 1;
		};
		const ring = (z: number, inset: number, outward: number, forward: number, bend: number) =>
			rim.map(({ corner: [cx, cy], out: [ox, oy] }) => {
				const [x, y] = [cx * (w / 2 - radius) + ox * (radius - inset), cy * (h / 2 - radius) + oy * (radius - inset)];
				return add([x, y, z], [ox * outward, oy * outward, forward], [x, y, w / 2, h / 2], bend);
			});
		const rings: number[][] = [];
		for (const side of [1, -1]) {
			const middle = add([0, 0, (side * d) / 2], [0, 0, side], [0, 0, w / 2, h / 2], 0);
			const flat = ring((side * d) / 2, bevel, 0, side, 0);
			for (const [i, a] of flat.entries()) {
				const b = flat[(i + 1) % flat.length];
				index.push(...(side > 0 ? [middle, b, a] : [middle, a, b]));
			}
			const bent = Array.from({ length: BEVEL_STEPS + 1 }, (_, step) => {
				const angle = (step / BEVEL_STEPS) * (Math.PI / 2);
				const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
				return ring(side * (d / 2 - bevel * (1 - cos)), bevel * (1 - sin), sin, side * cos, Math.sin(angle * 2));
			});
			rings.push(...(side > 0 ? bent : bent.toReversed()));
		}
		for (let r = 1; r < rings.length; r++)
			for (const [i, a] of rings[r - 1].entries()) {
				const next = (i + 1) % rim.length;
				const [b, c, e] = [rings[r - 1][next], rings[r][next], rings[r][i]];
				index.push(a, b, c, a, c, e);
			}
	}
	const geometry = new BufferGeometry();
	for (const [name, values, size] of [
		['position', position, 3],
		['normal', normal, 3],
		['face', face, 4],
		['look', look, 4],
	] as const)
		geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
	geometry.setIndex(index);
	return geometry;
}
