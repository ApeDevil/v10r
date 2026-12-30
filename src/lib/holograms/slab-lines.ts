import { roundedOutline } from './hologram-paths.ts';
import type { Hologram, HologramPoint, HologramShape, StrokeLine } from './hologram-talk.ts';

const FRONT_SPAN = [0, 0.72] as const;
const BACK_SPAN = [0.45, 0.95] as const;

type Slab = Extract<HologramShape, { kind: 'slab' }>;

const BEVEL_SHARE = 0.75;
const LINE_INSET = 0.3;

export const bevelOf = ({ size, radius }: Slab) => Math.min(radius * BEVEL_SHARE, size[2] * 0.45);

function slabLines(shape: Slab): StrokeLine[] {
	const {
		size: [w, h, depth],
		radius,
	} = shape;
	const inward = bevelOf(shape) * LINE_INSET;
	const d = depth - inward * 2;
	const front = roundedOutline(w - inward * 2, h - inward * 2, radius - inward, d / 2);
	const back = roundedOutline(w - inward * 2, h - inward * 2, radius - inward, -d / 2);
	const inset = radius * 0.3;
	const corners: HologramPoint[] = [
		[-w / 2 + inset, h / 2 - inset, 0],
		[w / 2 - inset, h / 2 - inset, 0],
		[w / 2 - inset, -h / 2 + inset, 0],
		[-w / 2 + inset, -h / 2 + inset, 0],
	];
	return [
		{ path: front, span: FRONT_SPAN },
		{ path: back, span: BACK_SPAN, faint: true },
		...corners.map(
			([x, y], i): StrokeLine => ({
				path: [
					[x, y, d / 2],
					[x, y, -d / 2],
				],
				span: [0.2 + i * 0.12, 0.4 + i * 0.12],
				faint: true,
			}),
		),
	];
}

export function linesOf({ shape }: Hologram): readonly StrokeLine[] {
	if (shape.kind === 'slab') return slabLines(shape);
	if (shape.kind === 'lines' || shape.kind === 'stroke') return shape.lines;
	return [];
}
