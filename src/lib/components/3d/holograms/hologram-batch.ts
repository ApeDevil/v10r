import {
	BufferAttribute,
	BufferGeometry,
	CanvasTexture,
	Color,
	CustomBlending,
	DataTexture,
	FloatType,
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
} from 'three';
import { distance, pathLength, roundedOutline } from '#lib/holograms/hologram-paths.ts';
import type { Hologram, HologramPoint, HologramTone } from '#lib/holograms/hologram-talk.ts';
import { linesOf } from '#lib/holograms/slab-lines.ts';
import type { TalkFrame } from '#lib/holograms/talk-timeline.ts';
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
const LINE_WIDTHS: Record<HologramTone, number> = { cyan: 0.0036, gold: 0.0016, light: 0.0062, ivory: 0.003 };
const DASH = 0.026;
const STATE_PARTS = 4;

const onScreen = (hex: string) => new Color().setStyle(hex).convertLinearToSRGB();

function lineGeometry(holograms: readonly Hologram[]): InstancedBufferGeometry {
	const from: number[] = [];
	const to: number[] = [];
	const stretch: number[] = [];
	const look: number[] = [];
	for (const [row, hologram] of holograms.entries()) {
		const tone = hologram.tone ?? 'cyan';
		let run = 0;
		for (const { path, dashed, faint, width, span: [first, last] = [0, 1] } of linesOf(hologram)) {
			const whole = pathLength(path) || 1;
			let done = 0;
			const brush = faint ? 3 : hologram.shape.kind === 'stroke' ? 2 : TONES.indexOf(tone === 'light' ? 'cyan' : tone);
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

function glassGeometry(holograms: readonly Hologram[]): BufferGeometry {
	const position: number[] = [];
	const normal: number[] = [];
	const face: number[] = [];
	const look: number[] = [];
	for (const [row, { shape }] of holograms.entries()) {
		if (shape.kind !== 'slab') continue;
		const [w, h, d] = shape.size;
		const rim = roundedOutline(w, h, shape.radius);
		const corner = (p: HologramPoint, n: HologramPoint, f: readonly [number, number, number, number]) => {
			position.push(...p);
			normal.push(...n);
			face.push(...f);
			look.push(row, shape.lattice ? 1 : 0);
		};
		const onFace = ([x, y]: HologramPoint, z: number, n: HologramPoint) => corner([x, y, z], n, [x, y, w / 2, h / 2]);
		for (let i = 1; i < rim.length; i++) {
			const [a, b] = [rim[i - 1], rim[i]];
			onFace([0, 0, 0], -d / 2, [0, 0, -1]);
			onFace(a, -d / 2, [0, 0, -1]);
			onFace(b, -d / 2, [0, 0, -1]);
			const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
			const side: HologramPoint = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long, 0];
			const across = (p: HologramPoint, z: number) =>
				corner([p[0], p[1], z], side, Math.abs(side[0]) > 0.5 ? [z, p[1], d / 2, h / 2] : [p[0], z, w / 2, d / 2]);
			across(a, d / 2);
			across(b, d / 2);
			across(b, -d / 2);
			across(a, d / 2);
			across(b, -d / 2);
			across(a, -d / 2);
		}
		for (let i = 1; i < rim.length; i++) {
			onFace([0, 0, 0], d / 2, [0, 0, 1]);
			onFace(rim[i], d / 2, [0, 0, 1]);
			onFace(rim[i - 1], d / 2, [0, 0, 1]);
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
	geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
	geometry.setAttribute('face', new BufferAttribute(new Float32Array(face), 4));
	geometry.setAttribute('look', new BufferAttribute(new Float32Array(look), 2));
	return geometry;
}

export class HologramBatch {
	readonly object = new Group();
	readonly #holograms: readonly Hologram[];
	readonly #states: DataTexture;
	readonly #atlas: CanvasTexture;
	readonly #materials: ShaderMaterial[];
	readonly #resolution = { value: new Vector2(1, 1) };
	readonly #pixel = { value: 1 };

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

		const states = { value: this.#states };
		const tones = { value: TONES.map((tone) => onScreen(HOLOGRAM_TONES[tone])) };
		const light = { transparent: true, depthWrite: false, blending: CustomBlending } as const;
		const glassMaterial = new ShaderMaterial({
			...light,
			vertexShader: GLASS_VERTEX,
			fragmentShader: GLASS_FRAGMENT,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor,
			uniforms: {
				states,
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
			uniforms: { states, tones, resolution: this.#resolution, pixel: this.#pixel },
		});
		const labelMaterial = new ShaderMaterial({
			...light,
			vertexShader: LABEL_VERTEX,
			fragmentShader: LABEL_FRAGMENT,
			blendSrc: OneFactor,
			blendDst: OneMinusSrcAlphaFactor,
			uniforms: { states, tones, atlas: { value: this.#atlas } },
		});
		this.#materials = [glassMaterial, lineMaterial, labelMaterial];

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

		for (const [order, mesh] of [
			new Mesh(glassGeometry(holograms), glassMaterial),
			new Mesh(lineGeometry(holograms), lineMaterial),
			new Mesh(labels, labelMaterial),
		].entries()) {
			mesh.frustumCulled = false;
			mesh.renderOrder = 10 + order;
			this.object.add(mesh);
		}
	}

	resize(width: number, height: number, pixel: number) {
		this.#resolution.value.set(width, height);
		this.#pixel.value = pixel;
	}

	show(frame: TalkFrame) {
		const data = this.#states.image.data as Float32Array;
		for (const [row, { id, shape }] of this.#holograms.entries()) {
			const place = frame.placements.get(id);
			const state = frame.states.get(id);
			if (!place || !state) continue;
			const [cos, sin] = [Math.cos(place.turn) * place.scale, Math.sin(place.turn) * place.scale];
			const foot = shape.kind === 'slab' ? -shape.size[1] / 2 : 0;
			const [x, y, z] = place.origin;
			data.set(
				[
					...[cos, 0, sin, x],
					...[0, place.scale * place.stretch, 0, y + foot * (1 - place.stretch) * place.scale],
					...[-sin, 0, cos, z],
					...[state.drawn, place.opacity, state.glow, place.erased],
				],
				row * STATE_PARTS * 4,
			);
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
