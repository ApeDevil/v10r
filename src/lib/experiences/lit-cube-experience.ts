/**
 * E5 — Interactive WebGL: a lit cube, turned and lit by parameters. The smallest scene that
 * needs a GPU path at all, so it can find out what WebGL actually does inside each host (a
 * website, a sandboxed MCP Apps View, a browser with WebGL switched off) without the product
 * browser's weight. The geometry and the lighting are computed once, here, for every renderer
 * (`lit-cube-geometry.ts`): WebGL rasterises them, SVG draws the same faces when WebGL is
 * missing, so the fallback is the same picture, not a substitute.
 */
import { cubeFaces } from './lit-cube-geometry.ts';
import { type ParameterState, parameterExperience } from './parameter-experience.ts';

export const LIT_CUBE_TONES = ['heating-flow', 'heating-return', 'refrigerant', 'brine', 'air', 'casing'] as const;

export interface LitCubeResult {
	/** Faces turned towards the viewer, brightest first. */
	visible: { face: string; light: number }[];
}

export const LIT_CUBE_EXPERIENCE = parameterExperience<LitCubeResult>({
	id: 'lit-cube',
	title: 'Lit cube (interactive WebGL)',
	summary:
		'A cube drawn with WebGL where the host allows it and as SVG where it does not: turn it, tilt it, move the light and choose its colour. It reports which renderer it got, so it doubles as a probe of what each host lets a View do.',
	version: 1,
	path: '/showcases/experiences/lit-cube',
	fields: [
		{
			kind: 'number',
			name: 'yaw',
			label: 'Turn',
			description: 'Rotation about the vertical axis.',
			min: -180,
			max: 180,
			step: 5,
			unit: '°',
			initial: 35,
		},
		{
			kind: 'number',
			name: 'pitch',
			label: 'Tilt',
			description: 'Rotation towards the viewer.',
			min: -60,
			max: 60,
			step: 5,
			unit: '°',
			initial: 20,
		},
		{
			kind: 'number',
			name: 'light',
			label: 'Light direction',
			description: 'Where the light comes from, around the vertical axis (0 = from the viewer).',
			min: 0,
			max: 345,
			step: 15,
			unit: '°',
			initial: 45,
		},
		{
			kind: 'choice',
			name: 'tone',
			label: 'Colour',
			description: 'The glyph colour role the cube is painted in.',
			options: LIT_CUBE_TONES.map((tone) => ({ value: tone, label: tone.replace('-', ' ') })),
			initial: 'heating-flow',
		},
	],
	result: (state: ParameterState) => ({
		visible: cubeFaces(Number(state.yaw), Number(state.pitch), Number(state.light))
			.map((face) => ({ face: face.name, light: face.light }))
			.sort((a, b) => b.light - a.light),
	}),
	describeResult: (result) => [
		`Visible faces, brightest first: ${result.visible.map((entry) => `${entry.face} (${Math.round(entry.light * 100)} %)`).join(', ')}.`,
	],
});
