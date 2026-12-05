/**
 * The lit cube's geometry and light, computed once for every renderer: which faces face the
 * viewer, where their corners land on a 2D picture, in which order to paint them and how bright
 * each is. WebGL rasterises exactly these faces; SVG draws exactly these faces. Orthographic view
 * along −z, y up in space and down on the picture.
 */
export type CubeFaceName = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface CubeFace {
	name: CubeFaceName;
	/** Corners on a picture spanning −1…1 (y down), counter-clockwise as seen. */
	points: [number, number][];
	/** Brightness, 0.3 (unlit) … 1 (facing the light). */
	light: number;
	/** Nearness of the face's centre; larger is nearer. */
	depth: number;
}

type Vec3 = [number, number, number];

const FACES: readonly { name: CubeFaceName; normal: Vec3; corners: Vec3[] }[] = [
	{
		name: 'front',
		normal: [0, 0, 1],
		corners: [
			[-1, -1, 1],
			[1, -1, 1],
			[1, 1, 1],
			[-1, 1, 1],
		],
	},
	{
		name: 'back',
		normal: [0, 0, -1],
		corners: [
			[1, -1, -1],
			[-1, -1, -1],
			[-1, 1, -1],
			[1, 1, -1],
		],
	},
	{
		name: 'right',
		normal: [1, 0, 0],
		corners: [
			[1, -1, 1],
			[1, -1, -1],
			[1, 1, -1],
			[1, 1, 1],
		],
	},
	{
		name: 'left',
		normal: [-1, 0, 0],
		corners: [
			[-1, -1, -1],
			[-1, -1, 1],
			[-1, 1, 1],
			[-1, 1, -1],
		],
	},
	{
		name: 'top',
		normal: [0, 1, 0],
		corners: [
			[-1, 1, 1],
			[1, 1, 1],
			[1, 1, -1],
			[-1, 1, -1],
		],
	},
	{
		name: 'bottom',
		normal: [0, -1, 0],
		corners: [
			[-1, -1, -1],
			[1, -1, -1],
			[1, -1, 1],
			[-1, -1, 1],
		],
	},
];

/** The cube's half-size on the picture: room for any turn and tilt inside −1…1. */
const SCALE = 0.5;
const AMBIENT = 0.3;
/** How high the light stands above the horizon. */
const LIGHT_ELEVATION = (40 * Math.PI) / 180;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function rotate([x, y, z]: Vec3, yaw: number, pitch: number): Vec3 {
	const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
	const x1 = x * cy + z * sy;
	const z1 = -x * sy + z * cy;
	return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
}

/** The faces seen at a turn, tilt and light direction (degrees), in paint order (far first). */
export function cubeFaces(yawDegrees: number, pitchDegrees: number, lightDegrees: number): CubeFace[] {
	const yaw = radians(yawDegrees);
	const pitch = radians(pitchDegrees);
	const azimuth = radians(lightDegrees);
	const light: Vec3 = [
		Math.sin(azimuth) * Math.cos(LIGHT_ELEVATION),
		Math.sin(LIGHT_ELEVATION),
		Math.cos(azimuth) * Math.cos(LIGHT_ELEVATION),
	];
	return FACES.flatMap((face) => {
		const normal = rotate(face.normal, yaw, pitch);
		if (normal[2] <= 1e-6) return [];
		const corners = face.corners.map((corner) => rotate(corner, yaw, pitch));
		const lambert = Math.max(0, normal[0] * light[0] + normal[1] * light[1] + normal[2] * light[2]);
		return [
			{
				name: face.name,
				points: corners.map(
					([x, y]) => [Number((x * SCALE).toFixed(4)), Number((-y * SCALE).toFixed(4))] as [number, number],
				),
				light: Number((AMBIENT + (1 - AMBIENT) * lambert).toFixed(2)),
				depth: corners.reduce((sum, corner) => sum + corner[2], 0) / corners.length,
			},
		];
	}).sort((a, b) => a.depth - b.depth);
}

/** Faces as SVG polygons in a −1…1 viewBox; `fill` gives each face its colour. */
export function cubeMarkup(faces: readonly CubeFace[], fill: (face: CubeFace) => string): string {
	return faces
		.map(
			(face) =>
				`<polygon points="${face.points.map(([x, y]) => `${x},${y}`).join(' ')}" style="fill:${fill(face)}" data-face="${face.name}"/>`,
		)
		.join('');
}

export const CUBE_VIEW_BOX = '-1 -1 2 2';
