import { roundedOutline } from './hologram-paths.ts';
import type { Hologram, HologramPoint, HologramShape, StrokeLine } from './hologram-talk.ts';

const FRONT_SPAN = [0, 0.72] as const;
const BACK_SPAN = [0.45, 0.95] as const;

type Slab = Extract<HologramShape, { kind: 'slab' }>;

function slabLines({ size: [w, h, d], radius }: Slab): StrokeLine[] {
	const front = roundedOutline(w, h, radius, d / 2);
	const back = roundedOutline(w, h, radius, -d / 2);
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
