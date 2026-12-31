import {
	ACESFilmicToneMapping,
	AdditiveBlending,
	BackSide,
	BoxGeometry,
	CanvasTexture,
	Color,
	DirectionalLight,
	HemisphereLight,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	type MeshStandardMaterial,
	type Object3D,
	OrthographicCamera,
	PCFShadowMap,
	PerspectiveCamera,
	PlaneGeometry,
	PMREMGenerator,
	PointLight,
	Scene,
	ShadowMaterial,
	Sprite,
	SpriteMaterial,
	Vector3,
	type WebGLRenderer,
	WebGLRenderTarget,
} from 'three';
import { LENS_ALBUM } from '#lib/holograms/hologram-parts.ts';
import type { HologramTalk, Shot } from '#lib/holograms/hologram-talk.ts';
import type { StageQuality } from '#lib/holograms/stage-quality.ts';
import { placementsOf, type ShotCue, surfaceOf, type TalkFrame, talkFrame } from '#lib/holograms/talk-timeline.ts';
import { HologramBatch } from './hologram-batch.ts';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';
import { StageFinish } from './stage-finish.ts';
import { StageFloor } from './stage-floor.ts';
import type { VeloPresenter } from './velo-presenter.ts';

const FURTHEST_ORBIT = 0.42;
const EFFORT: Record<StageQuality, { pixels: number; density: number; finished: boolean; detailed: boolean }> = {
	full: { pixels: 2_600_000, density: 2, finished: true, detailed: true },
	lean: { pixels: 1_500_000, density: 1.5, finished: true, detailed: false },
	light: { pixels: 1_100_000, density: 1.25, finished: false, detailed: false },
};
const LENS_PICTURE = { width: 512, height: 256, everyFrames: 3 } as const;
const REFLECTION_SHARE = 0.4;
const BOUNCES = 2;
const HELD_BY_HAND = 0.0035;
const DIVIDER = 0.0035;
const UP_TO_THE_EDGE = 0.9999;
const UP = new Vector3(0, 1, 0);

/** Where each light stands when the camera looks along the depth axis; the lights turn with the shot. */
const LIGHTS = {
	key: [1.5, 2.7, 2.6],
	rim: [-2.3, 2.3, -2.5],
	side: [-3.2, 1.2, 0.5],
	edge: [2.9, 1.9, -2.2],
} as const;

function studio(): Scene {
	const room = new Scene();
	const wall = (color: string, power: number, at: [number, number, number], size: [number, number, number]) => {
		const panel = new Mesh(
			new BoxGeometry(...size),
			new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }),
		);
		panel.position.set(...at);
		room.add(panel);
	};
	room.add(
		new Mesh(
			new BoxGeometry(20, 20, 20),
			new MeshBasicMaterial({
				color: new Color(HOLOGRAM_STAGE_COLORS.backdropMiddle).multiplyScalar(1.1),
				side: BackSide,
			}),
		),
	);
	wall(HOLOGRAM_STAGE_COLORS.keyLight, 6, [2.6, 5.4, 7], [4.2, 1.7, 0.2]);
	wall(HOLOGRAM_STAGE_COLORS.keyLight, 1.4, [-3.4, 4.2, 7.5], [1.4, 2.6, 0.2]);
	wall(HOLOGRAM_STAGE_COLORS.rimLight, 9, [-8, 2, -3], [0.2, 6, 2.5]);
	wall(HOLOGRAM_STAGE_COLORS.coolLight, 1.6, [8, 3, 4], [0.2, 4, 3]);
	wall(HOLOGRAM_STAGE_COLORS.hologramLight, 1.2, [6, 0.5, 7], [0.4, 2, 0.2]);
	return room;
}

function glowTexture(): CanvasTexture {
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 128;
	const ink = canvas.getContext('2d') as CanvasRenderingContext2D;
	const image = ink.createImageData(128, 128);
	for (let i = 0; i < 128 * 128; i++) {
		const away = Math.hypot((i % 128) - 63.5, Math.floor(i / 128) - 63.5) / 63.5;
		const level = Math.max(0, 1 - away) ** 2.4 * 0.6 + Math.exp(-((away / 0.09) ** 2));
		image.data.set([255, 255, 255, Math.min(255, level * 255)], i * 4);
	}
	ink.putImageData(image, 0, 0);
	return new CanvasTexture(canvas);
}

function withFollowers(talk: HologramTalk, roots: readonly string[]): ReadonlySet<string> {
	const found = new Set(roots);
	for (const { id, parent } of talk.holograms) if (parent && found.has(parent)) found.add(id);
	return found;
}

function rootsOf({ holograms }: HologramTalk): ReadonlyMap<string, string> {
	const roots = new Map<string, string>();
	for (const { id, parent } of holograms) roots.set(id, parent ? (roots.get(parent) ?? parent) : id);
	return roots;
}

/** The part of the picture that a moment fills, from its lower left corner, and how much wider it is seen there. */
interface Panel {
	x: number;
	y: number;
	width: number;
	height: number;
	wider: number;
}

const WHOLE: Panel = { x: 0, y: 0, width: 1, height: 1, wider: 1 };
const STACKED_WIDER = 0.45;

/** Two moments next to each other, or above each other in an upright picture. */
function halves(open: number, upright: boolean): readonly [beside: Panel, now: Panel] {
	const half = open / 2;
	if (!upright)
		return [
			{ ...WHOLE, width: half },
			{ ...WHOLE, x: half, width: 1 - half },
		];
	return [
		{ ...WHOLE, y: 1 - half, height: half, wider: 1 + STACKED_WIDER },
		{ ...WHOLE, height: 1 - half, wider: 1 + STACKED_WIDER * open },
	];
}

/** One thing on stage that shines: where, how wide, how strongly. */
interface Shining {
	middle: Vector3;
	width: number;
	light: number;
}

export class TalkStage {
	readonly #renderer: WebGLRenderer;
	readonly #scene = new Scene();
	readonly #camera = new PerspectiveCamera(24, 1, 0.05, 30);
	readonly #tipLight = new PointLight(HOLOGRAM_STAGE_COLORS.hologramLight, 0, 1.4, 2);
	readonly #bounces = Array.from(
		{ length: BOUNCES },
		() => new PointLight(HOLOGRAM_STAGE_COLORS.hologramLight, 0, 2.6, 1.7),
	);
	readonly #tipGlow: Sprite;
	readonly #key = new DirectionalLight(HOLOGRAM_STAGE_COLORS.keyLight, 2.5);
	readonly #rim = new DirectionalLight(HOLOGRAM_STAGE_COLORS.rimLight, 9);
	readonly #side = new DirectionalLight(HOLOGRAM_STAGE_COLORS.rimLight, 1.3);
	readonly #edge = new DirectionalLight(HOLOGRAM_STAGE_COLORS.coolLight, 2.6);
	readonly #reflection = new WebGLRenderTarget(1, 1);
	readonly #floor = new StageFloor(this.#reflection.texture);
	readonly #shadow = new Mesh(new PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.5 }));
	readonly #finish: StageFinish;
	readonly #lensPicture = new WebGLRenderTarget(LENS_PICTURE.width, LENS_PICTURE.height);
	readonly #lensEye = new PerspectiveCamera(75, LENS_PICTURE.width / LENS_PICTURE.height, 0.05, 10);
	readonly #albumEye = new OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 10);
	readonly #lensView = { value: new Matrix4() };
	readonly #lensPower = { value: 0 };
	readonly #lensAlbum = { value: 0 };
	#batch: HologramBatch | undefined;
	#talk: HologramTalk | undefined;
	#presenter: VeloPresenter | undefined;
	#sharp: ReadonlySet<string> = new Set();
	#roots: ReadonlyMap<string, string> = new Map();
	#shot: Shot | undefined;
	#quality: StageQuality = 'full';
	#frames = 0;
	#panel: Panel = WHOLE;
	#orbit = 0;
	#size = { width: 1, height: 1, density: 1 };
	readonly #fontFamily: string;

	constructor(renderer: WebGLRenderer, fontFamily: string) {
		this.#renderer = renderer;
		this.#fontFamily = fontFamily;
		renderer.toneMapping = ACESFilmicToneMapping;
		renderer.info.autoReset = false;
		renderer.toneMappingExposure = 1.12;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = PCFShadowMap;
		this.#finish = new StageFinish(renderer);

		const generator = new PMREMGenerator(renderer);
		const room = studio();
		this.#scene.environment = generator.fromScene(room, 0.02).texture;
		this.#scene.environmentIntensity = 0.55;
		generator.dispose();
		room.traverse((part) => {
			if (part instanceof Mesh) {
				part.geometry.dispose();
				part.material.dispose();
			}
		});

		for (const light of [this.#key, this.#rim]) {
			light.castShadow = true;
			light.shadow.mapSize.set(1024, 1024);
			light.shadow.bias = -0.0006;
			light.shadow.normalBias = 0.012;
			light.shadow.radius = 5;
			Object.assign(light.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 0.3, far: 8 });
		}
		this.#shadow.receiveShadow = true;
		this.#shadow.position.y = 0.001;
		this.#tipGlow = new Sprite(
			new SpriteMaterial({
				map: glowTexture(),
				color: HOLOGRAM_TONES.light,
				blending: AdditiveBlending,
				depthWrite: false,
				transparent: true,
				toneMapped: false,
			}),
		);
		this.#tipGlow.renderOrder = 20;
		this.#scene.add(
			this.#floor.object,
			this.#shadow,
			...[this.#key, this.#rim, this.#side, this.#edge].flatMap((light) => [light, light.target]),
			new HemisphereLight(HOLOGRAM_STAGE_COLORS.coolLight, HOLOGRAM_STAGE_COLORS.backdropMiddle, 0.5),
			this.#tipLight,
			...this.#bounces,
			this.#tipGlow,
		);
	}

	set quality(quality: StageQuality) {
		this.#quality = quality;
		this.#key.castShadow = EFFORT[quality].finished;
		this.#rim.castShadow = EFFORT[quality].detailed;
		this.resize(this.#size.width, this.#size.height, this.#size.density);
	}

	get load() {
		const { calls, triangles } = this.#renderer.info.render;
		return { calls, triangles, geometries: this.#renderer.info.memory.geometries };
	}

	get missing() {
		return this.#presenter?.missing ?? 0;
	}

	setPresenter(presenter: VeloPresenter) {
		this.#presenter = presenter;
		this.#scene.add(presenter.object);
		if (presenter.lens) this.#mirrorIn(presenter.lens.material as MeshStandardMaterial);
	}

	setTalk(talk: HologramTalk) {
		this.#batch?.dispose();
		if (this.#batch) this.#scene.remove(this.#batch.object);
		this.#talk = talk;
		this.#shot = undefined;
		this.#roots = rootsOf(talk);
		this.#batch = new HologramBatch(talk.holograms, this.#fontFamily);
		this.#scene.add(this.#batch.object);
	}

	#mirrorIn(material: MeshStandardMaterial) {
		material.onBeforeCompile = (shader) => {
			shader.uniforms.mirrored = { value: this.#lensPicture.texture };
			shader.uniforms.mirrorView = this.#lensView;
			shader.uniforms.mirrorPower = this.#lensPower;
			shader.uniforms.mirrorAlbum = this.#lensAlbum;
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', '#include <common>\nvarying vec3 vOnLens;')
				.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOnLens = vec3(uv, step(0.0, position.x));');
			shader.fragmentShader = shader.fragmentShader
				.replace(
					'#include <common>',
					`#include <common>
					varying vec3 vOnLens;
					uniform sampler2D mirrored;
					uniform mat4 mirrorView;
					uniform float mirrorPower;
					uniform float mirrorAlbum;`,
				)
				.replace(
					'#include <emissivemap_fragment>',
					`#include <emissivemap_fragment>
					vec3 away = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
					vec4 seen = mirrorView * vec4(away, 0.0);
					vec2 spot = seen.xy / max(seen.w, 1e-3) * 0.5 + 0.5;
					vec2 rim = smoothstep(vec2(0.0), vec2(0.12), spot) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - spot);
					float shown = rim.x * rim.y * step(0.0, seen.w);
					if (mirrorAlbum > 0.5) {
						spot = vec2((clamp(vOnLens.x, 0.0, 1.0) + step(0.5, vOnLens.z)) * 0.5, 1.0 - vOnLens.y);
						shown = 1.0;
					}
					totalEmissiveRadiance += texture2D(mirrored, spot).rgb * shown * mirrorPower;`,
				);
		};
		material.needsUpdate = true;
	}

	set orbit(angle: number) {
		this.#orbit = Math.min(FURTHEST_ORBIT, Math.max(-FURTHEST_ORBIT, angle));
	}

	get orbit() {
		return this.#orbit;
	}

	#cutTo(shot: Shot) {
		if (this.#shot === shot || !this.#talk) return;
		this.#shot = shot;
		this.#frames = 0;
		this.#sharp = withFollowers(this.#talk, shot.sharp ?? []);
		const { eye, look } = shot.camera;
		const yaw = Math.atan2(eye[0] - look[0], eye[2] - look[2]);
		const middle = new Vector3(shot.figure.at[0], 0.95, shot.figure.at[2]);
		for (const [light, at] of [
			[this.#key, LIGHTS.key],
			[this.#rim, LIGHTS.rim],
			[this.#side, LIGHTS.side],
			[this.#edge, LIGHTS.edge],
		] as const) {
			light.target.position.copy(middle);
			light.position.set(at[0], at[1], at[2]).applyAxisAngle(UP, yaw).add(middle);
		}
		this.#scene.environmentRotation.y = yaw;
		this.#batch?.lightFrom(
			this.#rim.position.clone().sub(middle),
			new Vector3(0.45, 0.62, 0.65).applyAxisAngle(UP, yaw),
		);
		if (this.#presenter) {
			this.#presenter.object.position.set(...shot.figure.at);
			this.#presenter.object.rotation.y = shot.figure.turn;
		}
	}

	#film({ camera }: ShotCue, seconds: number) {
		const aspect = this.#size.width / this.#size.height;
		const eye = new Vector3(...camera.eye);
		const look = new Vector3(...camera.look);
		const way = eye.clone().sub(look).applyAxisAngle(UP, this.#orbit);
		const drift = way.length() * HELD_BY_HAND;
		eye
			.copy(look)
			.add(way)
			.add(new Vector3(Math.sin(seconds * 0.63), Math.sin(seconds * 0.81 + 1), 0).multiplyScalar(drift));
		const lens = (Math.atan(Math.tan((camera.lens * Math.PI) / 360) * this.#panel.wider) * 360) / Math.PI;
		this.#camera.fov = lens;
		this.#camera.aspect = aspect;
		this.#camera.position.copy(eye);
		this.#camera.lookAt(look);
		this.#camera.updateProjectionMatrix();
		const { x, y, width, height } = this.#panel;
		const aside = [x * 2 + width - 1, y * 2 + height - 1] as const;
		this.#camera.projectionMatrix.elements[8] -= aside[0];
		this.#camera.projectionMatrix.elements[9] -= aside[1];
		this.#camera.projectionMatrixInverse.copy(this.#camera.projectionMatrix).invert();
		this.#camera.updateMatrixWorld();
		this.#floor.seenFrom(eye, look, lens, aspect, aside);
	}

	resize(width: number, height: number, density: number) {
		this.#size = { width, height, density };
		const { pixels, density: densest, finished } = EFFORT[this.#quality];
		const ratio = Math.min(density, densest, Math.sqrt(pixels / (width * height)));
		this.#renderer.setPixelRatio(ratio);
		this.#renderer.setSize(width, height, false);
		const [w, h] = [width * ratio, height * ratio];
		if (finished) this.#finish.resize(w, h);
		this.#reflection.setSize(Math.ceil(w * REFLECTION_SHARE), Math.ceil(h * REFLECTION_SHARE));
	}

	draw(seconds: number): TalkFrame | undefined {
		if (!this.#talk) return undefined;
		const frame = talkFrame(this.#talk, seconds);
		const { beside } = frame.shot;
		this.#renderer.info.reset();
		if (!beside) {
			this.#picture(frame, seconds, WHOLE);
			return frame;
		}
		const [left, right] = halves(beside.open, this.#size.width < this.#size.height);
		this.#renderer.setClearColor(HOLOGRAM_TONES.gold);
		this.#renderer.clear();
		this.#renderer.setClearColor(HOLOGRAM_STAGE_COLORS.backdropEdge, 0);
		this.#renderer.setScissorTest(true);
		this.#picture(talkFrame(this.#talk, beside.seconds), beside.seconds, left);
		this.#picture(frame, seconds, right);
		this.#renderer.setScissorTest(false);
		return frame;
	}

	#within({ x, y, width, height }: Panel) {
		const { width: w, height: h } = this.#size;
		const gap = Math.max(1, Math.min(w, h) * DIVIDER) / 2;
		const [left, low] = [x > 0 ? x * w + gap : 0, y > 0 ? y * h + gap : 0];
		const right = x + width < UP_TO_THE_EDGE ? (x + width) * w - gap : w;
		const high = y + height < UP_TO_THE_EDGE ? (y + height) * h - gap : h;
		this.#renderer.setScissor(left, low, Math.max(0, right - left), Math.max(0, high - low));
	}

	#picture(frame: TalkFrame, seconds: number, panel: Panel) {
		const [talk, batch, presenter] = [this.#talk, this.#batch, this.#presenter];
		if (!talk || !batch) return;
		this.#panel = panel;
		this.#within(panel);
		this.#cutTo(frame.shot.shot);
		this.#film(frame.shot, seconds);
		presenter?.pose(frame.cue, seconds, this.#camera.position);
		const placements = presenter
			? placementsOf(talk, frame.states, (name) => presenter.socket(name))
			: frame.placements;
		batch.show(frame.states, placements, this.#sharp);
		const shining = this.#shiningOf({ ...frame, placements });
		this.#lightTip(frame);
		if (presenter) {
			this.#bounceOnto(presenter.heart, shining);
			this.#floor.stoodOnBy(presenter.feet);
		}
		this.#floor.litBy(
			shining.map(({ middle, width, light }) => ({
				x: middle.x,
				z: middle.z,
				radius: 0.22 + width * 0.55,
				level: (0.3 * light) / (0.6 + middle.y),
			})),
		);

		if (presenter?.lens && this.#frames % LENS_PICTURE.everyFrames === 0) this.#paintLenses(shining);
		this.#render(this.#focusOf(placements), shining.length > 0);
		this.#frames++;
	}

	#focusOf(placements: TalkFrame['placements']): { distance: number; aperture: number } | undefined {
		const focus = this.#shot?.focus;
		if (!focus) return undefined;
		const place = placements.get(focus.on)?.origin ?? this.#presenter?.socket(focus.on).origin;
		if (!place) return undefined;
		const ahead = this.#camera.getWorldDirection(new Vector3());
		return {
			distance: Math.max(0.1, new Vector3(...place).sub(this.#camera.position).dot(ahead)),
			aperture: focus.softness,
		};
	}

	#bounceOnto(heart: Vector3, shining: readonly Shining[]) {
		const near = shining
			.map(({ middle, width, light }) => {
				const way = heart.clone().sub(middle);
				const far = way.length();
				const place = middle.clone().addScaledVector(way.normalize(), Math.min(far * 0.4, width * 0.35));
				return { place, power: light / (0.2 + far * far), light };
			})
			.toSorted((a, b) => b.power - a.power);
		for (const [i, bounce] of this.#bounces.entries()) {
			const from = near[i];
			bounce.intensity = from ? from.light * 0.85 : 0;
			if (from) bounce.position.copy(from.place);
		}
	}

	#lightTip({ cue }: TalkFrame) {
		const tip = this.#presenter?.tip ?? (cue.tip ? new Vector3(...cue.tip) : undefined);
		const light = tip ? cue.light : 0;
		if (tip) {
			this.#tipLight.position.copy(tip);
			this.#tipGlow.position.copy(tip);
		}
		this.#tipLight.intensity = light * 0.16;
		this.#tipGlow.visible = light > 0.01;
		this.#tipGlow.scale.setScalar(0.08 + 0.09 * light);
		(this.#tipGlow.material as SpriteMaterial).opacity = light;
	}

	#render(focus: { distance: number; aperture: number } | undefined, reflecting: boolean) {
		const [renderer, batch, finish] = [this.#renderer, this.#batch as HologramBatch, this.#finish];
		const ratio = renderer.getPixelRatio();
		const [w, h] = [this.#size.width * ratio, this.#size.height * ratio];
		const { finished, detailed } = EFFORT[this.#quality];
		const mirrored = detailed && this.#feetInPicture();
		if (mirrored || reflecting) this.#reflect(w, h, ratio, mirrored);
		this.#floor.reflecting = mirrored || reflecting;
		batch.resize(w, h, ratio);
		if (!finished) {
			renderer.render(this.#scene, this.#camera);
			return;
		}
		finish.seenBy(this.#camera);
		batch.object.visible = false;
		renderer.setRenderTarget(finish.target);
		renderer.render(this.#scene, this.#camera);
		batch.object.visible = true;
		if (detailed) finish.shadeCrevices();
		const layered = detailed && focus && this.#sharp.size > 0;
		batch.layer = layered ? 'soft' : 'all';
		this.#addHolograms();
		if (detailed && focus) {
			batch.distancesOnly = true;
			this.#addHolograms();
			batch.distancesOnly = false;
			finish.defocus(focus.distance, focus.aperture);
		}
		if (layered) {
			batch.layer = 'sharp';
			this.#addHolograms();
			batch.layer = 'all';
		}
		finish.show();
	}

	#addHolograms() {
		this.#onlyHolograms(() => {
			this.#renderer.autoClear = false;
			this.#renderer.setRenderTarget(this.#finish.target);
			this.#renderer.render(this.#scene, this.#camera);
			this.#renderer.autoClear = true;
		}, [this.#tipGlow]);
	}

	#onlyHolograms(render: () => void, besides: readonly Object3D[] = []) {
		const others = this.#scene.children.filter(
			(part) => part !== this.#batch?.object && !besides.includes(part) && part.visible,
		);
		for (const part of others) part.visible = false;
		const shadows = this.#renderer.shadowMap.autoUpdate;
		this.#renderer.shadowMap.autoUpdate = false;
		render();
		this.#renderer.shadowMap.autoUpdate = shadows;
		for (const part of others) part.visible = true;
	}

	#feetInPicture(): boolean {
		const feet = this.#key.shadow.map ? (this.#presenter?.feet ?? []) : [];
		return feet.some((foot) => {
			const { x, y } = foot.project(this.#camera);
			return Math.abs(x) < 1.2 && Math.abs(y) < 1.15;
		});
	}

	#reflect(width: number, height: number, ratio: number, withFigure: boolean) {
		const batch = this.#batch as HologramBatch;
		const figure = withFigure ? this.#presenter : undefined;
		const lights = [this.#key, this.#rim, this.#side, this.#edge];
		batch.mirrored = true;
		batch.resize(width * REFLECTION_SHARE, height * REFLECTION_SHARE, Math.max(0.5, ratio * REFLECTION_SHARE));
		if (figure) figure.mirrored = true;
		for (const light of lights) light.position.y *= -1;
		this.#onlyHolograms(
			() => {
				this.#renderer.setRenderTarget(this.#reflection);
				this.#renderer.clear();
				this.#renderer.render(this.#scene, this.#camera);
				this.#renderer.setRenderTarget(null);
			},
			figure ? [figure.object, ...lights] : [],
		);
		for (const light of lights) light.position.y *= -1;
		if (figure) figure.mirrored = false;
		batch.mirrored = false;
	}

	#paintLenses(shining: readonly Shining[]) {
		const [presenter, batch] = [this.#presenter as VeloPresenter, this.#batch as HologramBatch];
		const album = !!this.#shot?.lenses;
		const brightest = shining.toSorted((a, b) => b.light - a.light)[0];
		this.#lensAlbum.value = album ? 1 : 0;
		this.#lensPower.value = 0;
		if (!EFFORT[this.#quality].detailed || (!album && !brightest)) return;
		this.#lensPower.value = album ? 0.6 : 0.9;
		if (album) {
			this.#albumEye.position.set((LENS_ALBUM.left[0] + LENS_ALBUM.right[0]) / 2, 0, 2);
			this.#albumEye.updateMatrixWorld();
		} else if (brightest) {
			this.#lensEye.position.copy(presenter.lensCenter);
			this.#lensEye.lookAt(brightest.middle);
			this.#lensEye.updateMatrixWorld();
			this.#lensView.value.multiplyMatrices(this.#lensEye.projectionMatrix, this.#lensEye.matrixWorldInverse);
		}
		batch.resize(LENS_PICTURE.width, LENS_PICTURE.height, 0.8);
		this.#onlyHolograms(() => {
			this.#renderer.setRenderTarget(this.#lensPicture);
			this.#renderer.clear();
			this.#renderer.render(this.#scene, album ? this.#albumEye : this.#lensEye);
			this.#renderer.setRenderTarget(null);
		});
	}

	#shiningOf({ states, placements }: Pick<TalkFrame, 'states' | 'placements'>): Shining[] {
		const found = new Map<string, Shining>();
		for (const { id, shape } of this.#talk?.holograms ?? []) {
			if (shape.kind !== 'slab') continue;
			const [state, place] = [states.get(id), placements.get(id)];
			if (!state || !place || Math.abs(place.origin[0]) > 50) continue;
			const scale = Math.hypot(...place.x);
			const face = shape.size[0] * shape.size[1] * scale ** 2 * place.stretch;
			const light = surfaceOf(state) * place.opacity * (1 - place.erased) * face * (0.7 + state.glow * 0.6);
			if (light < 0.0005) continue;
			const root = this.#roots.get(id) ?? id;
			const sum = found.get(root) ?? { middle: new Vector3(), width: 0, light: 0 };
			sum.middle.addScaledVector(new Vector3(...place.origin), light);
			sum.width = Math.max(sum.width, shape.size[0] * scale);
			sum.light += light;
			found.set(root, sum);
		}
		return [...found.values()].map(({ middle, width, light }) => ({
			middle: middle.divideScalar(light),
			width,
			light: 1 - Math.exp(-light * 4),
		}));
	}

	dispose() {
		this.#batch?.dispose();
		this.#presenter?.dispose();
		this.#finish.dispose();
		this.#floor.dispose();
		this.#reflection.dispose();
		this.#lensPicture.dispose();
		this.#shadow.geometry.dispose();
		this.#shadow.material.dispose();
		this.#scene.environment?.dispose();
		(this.#tipGlow.material as SpriteMaterial).map?.dispose();
		this.#renderer.dispose();
	}
}
