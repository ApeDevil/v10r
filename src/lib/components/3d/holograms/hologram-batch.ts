import {
	BackSide,
	BufferAttribute,
	BufferGeometry,
	CanvasTexture,
	Color,
	CustomBlending,
	DataTexture,
	FloatType,
	FrontSide,
	Group,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	LinearFilter,
	LinearMipmapLinearFilter,
	MaxEquation,
	Mesh,
	OneFactor,
	OneMinusSrcAlphaFactor,
	RGBAFormat,
	ShaderMaterial,
	Vector2,
	Vector3,
} from 'three';
import { distance, pathLength } from '#lib/holograms/hologram-paths.ts';
import type { Hologram, HologramTone } from '#lib/holograms/hologram-talk.ts';
import { linesOf } from '#lib/holograms/slab-lines.ts';
import { type HologramPlacement, type HologramState, surfaceOf } from '#lib/holograms/talk-timeline.ts';
import { glassGeometry } from './glass-geometry.ts';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';
import {
	GLASS_FRAGMENT,
	GLASS_VERTEX,
	LABEL_FRAGMENT,
	LABEL_VERTEX,
	LINE_FRAGMENT,
	LINE_VERTEX,
} from './hologram-shaders.ts';
import { printLabels } from './label-atlas.ts';

const TONES: readonly HologramTone[] = ['cyan', 'gold', 'light', 'ivory'];
const LINE_WIDTHS: Record<HologramTone, number> = { cyan: 0.0034, gold: 0.0026, light: 0.0062, ivory: 0.003 };
const DASH = 0.026;
const STATE_PARTS = 5;
const FAINT_BRUSH = 4;
const STREAK_BRUSH = 5;

const onScreen = (hex: string) => new Color().setStyle(hex).convertLinearToSRGB();

function lineGeometry(holograms: readonly Hologram[]): InstancedBufferGeometry {
	const from: number[] = [];
	const to: number[] = [];
	const stretch: number[] = [];
	const look: number[] = [];
	for (const [row, hologram] of holograms.entries()) {
		const tone = hologram.tone ?? 'cyan';
		let run = 0;
		for (const { path, dashed, faint, streak, width, span: [first, last] = [0, 1] } of linesOf(hologram)) {
			const whole = pathLength(path) || 1;
			let done = 0;
			const brush = streak
				? STREAK_BRUSH
				: faint
					? FAINT_BRUSH
					: hologram.shape.kind === 'stroke'
						? 2
						: TONES.indexOf(tone === 'light' ? 'cyan' : tone);
			const thin = dashed && tone === 'light' ? 0.0042 : LINE_WIDTHS[tone];
			for (let i = 1; i < path.length; i++) {
				const step = distance(path[i - 1], path[i]);
				if (step === 0) continue;
				from.push(...path[i - 1]);
				to.push(...path[i]);
				const share = (length: number) => first + (length / whole) * (last - first);
				stretch.push(share(done), share(done + step), run, run + step);
				look.push((width ?? thin) * (faint ? 0.6 : 1), brush, dashed ? DASH : 0, row);
				done += step;
				run += step;
			}
		}
	}
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
	geometry.setIndex([0, 1, 2, 0, 2, 3]);
	geometry.setAttribute('from', new InstancedBufferAttribute(new Float32Array(from), 3));
	geometry.setAttribute('to', new InstancedBufferAttribute(new Float32Array(to), 3));
	geometry.setAttribute('stretch', new InstancedBufferAttribute(new Float32Array(stretch), 4));
	geometry.setAttribute('look', new InstancedBufferAttribute(new Float32Array(look), 4));
	geometry.instanceCount = from.length / 3;
	return geometry;
}

export class HologramBatch {
	readonly object = new Group();
	readonly #holograms: readonly Hologram[];
	readonly #states: DataTexture;
	readonly #atlas: CanvasTexture;
	readonly #materials: ShaderMaterial[];
	readonly #depthOnly: Mesh;
	readonly #resolution = { value: new Vector2(1, 1) };
	readonly #pixel = { value: 1 };
	readonly #mirror = { value: 1 };
	readonly #layer = { value: 0 };
	readonly #warmWay = { value: new Vector3(-0.7, 0.3, -0.6) };
	readonly #keyWay = { value: new Vector3(0.4, 0.7, 0.6) };

	constructor(holograms: readonly Hologram[], fontFamily: string) {
		this.#holograms = holograms;
		this.#states = new DataTexture(
			new Float32Array(holograms.length * STATE_PARTS * 4),
			STATE_PARTS,
			holograms.length,
			RGBAFormat,
			FloatType,
		);
		const { canvas, sprites } = printLabels(holograms, fontFamily);
		this.#atlas = new CanvasTexture(canvas);
		this.#atlas.minFilter = LinearMipmapLinearFilter;
		this.#atlas.magFilter = LinearFilter;
		this.#atlas.anisotropy = 4;

		const placing = { states: { value: this.#states }, mirror: this.#mirror, layer: this.#layer };
		const tones = { value: TONES.map((tone) => onScreen(HOLOGRAM_TONES[tone])) };
		const light = { transparent: true, depthWrite: false, blending: CustomBlending } as const;
		const glassOf = (inside: boolean) =>
			new ShaderMaterial({
				...light,
				side: inside ? BackSide : FrontSide,
				vertexShader: GLASS_VERTEX,
				fragmentShader: GLASS_FRAGMENT,
				blendSrc: OneFactor,
				blendDst: OneMinusSrcAlphaFactor,
				uniforms: {
					...placing,
					inside: { value: inside ? 1 : 0 },
					warm: { value: onScreen(HOLOGRAM_STAGE_COLORS.rimLight) },
					warmWay: this.#warmWay,
					keyWay: this.#keyWay,
					glass: { value: onScreen(HOLOGRAM_STAGE_COLORS.glass) },
					light: { value: onScreen(HOLOGRAM_TONES.cyan) },
				},
			});
		const lineMaterial = new ShaderMaterial({
			...light,
			vertexShader: LINE_VERTEX,
			fragmentShader: LINE_FRAGMENT,
			blendEquation: MaxEquation,
			blendSrc: OneFactor,
			blendDst: OneFactor,
			uniforms: { ...placing, tones, resolution: this.#resolution, pixel: this.#pixel },
		});
		const labelMaterial = new ShaderMaterial({
			...light,
			vertexShader: LABEL_VERTEX,
			fragmentShader: LABEL_FRAGMENT,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor,
			uniforms: { ...placing, tones, atlas: { value: this.#atlas } },
		});
		const [glassBehind, glassAhead] = [glassOf(true), glassOf(false)];
		this.#materials = [glassBehind, glassAhead, lineMaterial, labelMaterial];

		const labels = new BufferGeometry();
		const corners = [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 0],
			[1, 1],
			[0, 1],
		];
		const position = sprites.flatMap((s) =>
			corners.flatMap(([x, y]) => [s.centerX + (x - 0.5) * s.width, (y - 0.5) * s.height, x]),
		);
		labels.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
		labels.setAttribute(
			'uv',
			new BufferAttribute(new Float32Array(sprites.flatMap((s) => corners.flatMap(([x, y]) => [s.u[x], s.v[y]]))), 2),
		);
		labels.setAttribute(
			'look',
			new BufferAttribute(
				new Float32Array(
					sprites.flatMap((s) =>
						corners.flatMap(() => [s.hologram, TONES.indexOf(holograms[s.hologram].tone ?? 'ivory')]),
					),
				),
				2,
			),
		);

		const bodies = glassGeometry(holograms);
		const depthOnly = glassOf(false);
		Object.assign(depthOnly, { colorWrite: false, depthWrite: true });
		this.#materials.push(depthOnly);
		this.#depthOnly = new Mesh(bodies, depthOnly);
		this.#depthOnly.visible = false;
		for (const [order, mesh] of [
			new Mesh(bodies, glassBehind),
			new Mesh(bodies, glassAhead),
			new Mesh(lineGeometry(holograms), lineMaterial),
			new Mesh(labels, labelMaterial),
			this.#depthOnly,
		].entries()) {
			mesh.frustumCulled = false;
			mesh.renderOrder = 10 + order;
			this.object.add(mesh);
		}
	}

	/** Lets the glass count as something solid for whatever measures distances in the picture. */
	set distancesOnly(distancesOnly: boolean) {
		for (const child of this.object.children) child.visible = (child === this.#depthOnly) === distancesOnly;
	}

	resize(width: number, height: number, pixel: number) {
		this.#resolution.value.set(width, height);
		this.#pixel.value = pixel;
	}

	/** Draws upside down below the floor, for the floor to reflect. */
	set mirrored(mirrored: boolean) {
		this.#mirror.value = mirrored ? -1 : 1;
	}

	/** Draws everything, only what is out of focus, or only what is sharp. */
	set layer(layer: 'all' | 'soft' | 'sharp') {
		this.#layer.value = ['all', 'soft', 'sharp'].indexOf(layer);
	}

	lightFrom(warm: Vector3, key: Vector3) {
		this.#warmWay.value.copy(warm).normalize();
		this.#keyWay.value.copy(key).normalize();
	}

	show(
		states: ReadonlyMap<string, HologramState>,
		placements: ReadonlyMap<string, HologramPlacement>,
		sharp: ReadonlySet<string>,
	) {
		const data = this.#states.image.data as Float32Array;
		for (const [row, { id, shape }] of this.#holograms.entries()) {
			const place = placements.get(id);
			const state = states.get(id);
			if (!place || !state) continue;
			const { x, y, z, origin, stretch } = place;
			const lift = shape.kind === 'slab' ? (-shape.size[1] / 2) * (1 - stretch) : 0;
			let at = row * STATE_PARTS * 4;
			for (const axis of [0, 1, 2]) {
				data[at++] = x[axis];
				data[at++] = y[axis] * stretch;
				data[at++] = z[axis];
				data[at++] = origin[axis] + y[axis] * lift;
			}
			data[at++] = state.drawn;
			data[at++] = place.opacity;
			data[at++] = state.glow;
			data[at++] = place.erased;
			data[at++] = sharp.has(id) ? 1 : 0;
			data[at++] = Math.hypot(...x);
			data[at++] = surfaceOf(state);
			data[at++] = state.pulse;
		}
		this.#states.needsUpdate = true;
	}

	dispose() {
		for (const child of this.object.children) (child as Mesh).geometry.dispose();
		for (const material of this.#materials) material.dispose();
		this.#states.dispose();
		this.#atlas.dispose();
	}
}
