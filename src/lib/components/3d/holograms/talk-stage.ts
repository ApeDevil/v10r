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
	PCFShadowMap,
	PerspectiveCamera,
	PlaneGeometry,
	PMREMGenerator,
	PointLight,
	Scene,
	ShaderMaterial,
	Sprite,
	SpriteMaterial,
	Vector3,
	type WebGLRenderer,
	WebGLRenderTarget,
} from 'three';
import type { HologramTalk } from '#lib/holograms/hologram-talk.ts';
import type { StageQuality } from '#lib/holograms/stage-quality.ts';
import { type TalkFrame, talkFrame } from '#lib/holograms/talk-timeline.ts';
import { HologramBatch } from './hologram-batch.ts';
import { HOLOGRAM_STAGE_COLORS, HOLOGRAM_TONES } from './hologram-palette.ts';
import type { VeloPresenter } from './velo-presenter.ts';

export interface StageView {
	center: readonly [x: number, y: number];
	width: number;
	height: number;
	presenter: { at: readonly [number, number, number]; turn: number };
	glow: readonly [number, number, number];
}

const FIELD_OF_VIEW = 24;
const FURTHEST_ORBIT = 0.42;
const FULL_PIXELS = 2_600_000;
const LIGHT_PIXELS = 1_100_000;
const REFLECTION = { width: 192, height: 96, everyFrames: 3 } as const;

const BACKDROP_FRAGMENT = /* glsl */ `
uniform vec3 edge;
uniform vec3 middle;
uniform vec2 focus;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
	float away = length((vUv - focus) * vec2(1.0, 0.85));
	vec3 color = mix(middle, edge, smoothstep(0.05, 0.85, away));
	gl_FragColor = vec4(color + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
}
`;

const onScreen = (hex: string) => new Color().setStyle(hex).convertLinearToSRGB();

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
				color: new Color(HOLOGRAM_STAGE_COLORS.backdropMiddle).multiplyScalar(0.7),
				side: BackSide,
			}),
		),
	);
	wall(HOLOGRAM_STAGE_COLORS.keyLight, 5, [1.5, 5, 7], [4, 2.4, 0.2]);
	wall(HOLOGRAM_STAGE_COLORS.rimLight, 5, [-8, 2, -3], [0.2, 6, 2.5]);
	wall(HOLOGRAM_STAGE_COLORS.coolLight, 2.2, [8, 3, 4], [0.2, 4, 3]);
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

export class TalkStage {
	readonly #renderer: WebGLRenderer;
	readonly #scene = new Scene();
	readonly #camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 30);
	readonly #tipLight = new PointLight(HOLOGRAM_STAGE_COLORS.hologramLight, 0, 1.4, 2);
	readonly #wash = new PointLight(HOLOGRAM_STAGE_COLORS.hologramLight, 0, 3.2, 1.6);
	readonly #tipGlow: Sprite;
	readonly #key: DirectionalLight;
	readonly #backdrop: ShaderMaterial;
	readonly #reflection = new WebGLRenderTarget(REFLECTION.width, REFLECTION.height);
	readonly #lensEye = new PerspectiveCamera(75, REFLECTION.width / REFLECTION.height, 0.05, 10);
	readonly #lensView = { value: new Matrix4() };
	readonly #lensPower = { value: 0 };
	#batch: HologramBatch | undefined;
	#talk: HologramTalk | undefined;
	#presenter: VeloPresenter | undefined;
	#view: StageView | undefined;
	#quality: StageQuality = 'full';
	#frames = 0;
	#orbit = 0;
	#size = { width: 1, height: 1, density: 1 };
	readonly #fontFamily: string;

	constructor(renderer: WebGLRenderer, fontFamily: string) {
		this.#renderer = renderer;
		this.#fontFamily = fontFamily;
		renderer.toneMapping = ACESFilmicToneMapping;
		renderer.toneMappingExposure = 1.05;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = PCFShadowMap;

		this.#backdrop = new ShaderMaterial({
			vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
			fragmentShader: BACKDROP_FRAGMENT,
			depthTest: false,
			depthWrite: false,
			uniforms: {
				edge: { value: onScreen(HOLOGRAM_STAGE_COLORS.backdropEdge) },
				middle: { value: onScreen(HOLOGRAM_STAGE_COLORS.backdropMiddle) },
				focus: { value: { x: 0.55, y: 0.5 } },
			},
		});
		const backdrop = new Mesh(new PlaneGeometry(2, 2), this.#backdrop);
		backdrop.frustumCulled = false;
		backdrop.renderOrder = -10;
		this.#scene.add(backdrop);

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

		this.#key = new DirectionalLight(HOLOGRAM_STAGE_COLORS.keyLight, 2.5);
		this.#key.castShadow = true;
		this.#key.shadow.mapSize.set(1024, 1024);
		this.#key.shadow.bias = -0.0006;
		this.#key.shadow.normalBias = 0.012;
		this.#key.shadow.radius = 5;
		Object.assign(this.#key.shadow.camera, { left: -0.9, right: 0.9, top: 1.1, bottom: -1.1, near: 0.5, far: 8 });
		const rim = new DirectionalLight(HOLOGRAM_STAGE_COLORS.rimLight, 2.6);
		rim.position.set(-2.2, 2.6, -3.4);
		this.#scene.add(
			this.#key,
			this.#key.target,
			rim,
			new HemisphereLight(HOLOGRAM_STAGE_COLORS.coolLight, HOLOGRAM_STAGE_COLORS.backdropEdge, 0.35),
		);
		this.#scene.add(this.#tipLight, this.#wash);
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
		this.#scene.add(this.#tipGlow);
	}

	set quality(quality: StageQuality) {
		this.#quality = quality;
		this.#key.castShadow = quality === 'full';
		this.resize(this.#size.width, this.#size.height, this.#size.density);
	}

	get #viewer() {
		return new Vector3(this.#view?.center[0], this.#view?.center[1], this.#camera.position.length());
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
		this.#place();
	}

	setTalk(talk: HologramTalk, view: StageView) {
		this.#batch?.dispose();
		if (this.#batch) this.#scene.remove(this.#batch.object);
		this.#talk = talk;
		this.#view = view;
		this.#batch = new HologramBatch(talk.holograms, this.#fontFamily);
		this.#scene.add(this.#batch.object);
		this.#place();
	}

	#mirrorIn(material: MeshStandardMaterial) {
		material.onBeforeCompile = (shader) => {
			shader.uniforms.mirrored = { value: this.#reflection.texture };
			shader.uniforms.mirrorView = this.#lensView;
			shader.uniforms.mirrorPower = this.#lensPower;
			shader.fragmentShader = shader.fragmentShader
				.replace(
					'#include <common>',
					`#include <common>
					uniform sampler2D mirrored;
					uniform mat4 mirrorView;
					uniform float mirrorPower;`,
				)
				.replace(
					'#include <emissivemap_fragment>',
					`#include <emissivemap_fragment>
					vec3 away = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
					vec4 seen = mirrorView * vec4(away, 0.0);
					vec2 spot = seen.xy / max(seen.w, 1e-3) * 0.5 + 0.5;
					vec2 rim = smoothstep(vec2(0.0), vec2(0.12), spot) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - spot);
					totalEmissiveRadiance += texture2D(mirrored, spot).rgb * rim.x * rim.y * step(0.0, seen.w) * mirrorPower;`,
				);
		};
		material.needsUpdate = true;
	}

	#place() {
		if (!this.#view) return;
		const { presenter, glow } = this.#view;
		this.#wash.position.set(...glow);
		if (this.#presenter) {
			this.#presenter.object.position.set(...presenter.at);
			this.#presenter.object.rotation.y = presenter.turn;
		}
		this.#key.target.position.set(presenter.at[0], 1, presenter.at[2]);
		this.#key.position.set(presenter.at[0] + 1.3, 3.2, presenter.at[2] + 2.9);
		this.#frame();
	}

	set orbit(angle: number) {
		this.#orbit = Math.min(FURTHEST_ORBIT, Math.max(-FURTHEST_ORBIT, angle));
		this.#frame();
	}

	get orbit() {
		return this.#orbit;
	}

	#frame() {
		if (!this.#view) return;
		const { center, width, height } = this.#view;
		const aspect = this.#size.width / this.#size.height;
		const tall = Math.max(height, width / aspect);
		const away = tall / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
		this.#camera.aspect = aspect;
		this.#camera.position.set(center[0] + Math.sin(this.#orbit) * away, center[1], Math.cos(this.#orbit) * away);
		this.#camera.lookAt(center[0], center[1], 0);
		this.#camera.updateProjectionMatrix();
	}

	resize(width: number, height: number, density: number) {
		this.#size = { width, height, density };
		const most = this.#quality === 'full' ? FULL_PIXELS : LIGHT_PIXELS;
		const ratio = Math.min(density, this.#quality === 'full' ? 2 : 1.25, Math.sqrt(most / (width * height)));
		this.#renderer.setPixelRatio(ratio);
		this.#renderer.setSize(width, height, false);
		this.#frame();
	}

	draw(seconds: number): TalkFrame | undefined {
		if (!this.#talk || !this.#batch) return undefined;
		const frame = talkFrame(this.#talk, seconds);
		this.#batch.show(frame);
		this.#presenter?.pose(frame.cue, seconds, this.#viewer);
		const shown = this.#lightOf(frame);
		const tip = this.#presenter?.tip ?? (frame.cue.tip ? new Vector3(...frame.cue.tip) : undefined);
		const light = tip ? frame.cue.light : 0;
		if (tip) {
			this.#tipLight.position.copy(tip);
			this.#tipGlow.position.copy(tip);
		}
		this.#tipLight.intensity = light * 0.16;
		this.#tipGlow.visible = light > 0.01;
		this.#tipGlow.scale.setScalar(0.1 + 0.09 * light);
		(this.#tipGlow.material as SpriteMaterial).opacity = light;
		this.#wash.intensity = shown * 0.9;

		const ratio = this.#renderer.getPixelRatio();
		if (this.#presenter?.lens && this.#frames % REFLECTION.everyFrames === 0) this.#mirror(shown);
		this.#batch.resize(this.#size.width * ratio, this.#size.height * ratio, ratio);
		this.#renderer.render(this.#scene, this.#camera);
		this.#frames++;
		return frame;
	}

	#mirror(shown: number) {
		const presenter = this.#presenter;
		if (!presenter || !this.#view || !this.#batch) return;
		this.#lensPower.value = this.#quality === 'full' ? 0.9 : 0;
		if (this.#quality !== 'full' || shown < 0.01) {
			this.#lensPower.value = 0;
			return;
		}
		this.#lensEye.position.copy(presenter.lensCenter);
		this.#lensEye.lookAt(...this.#view.glow);
		this.#lensEye.updateMatrixWorld();
		this.#lensView.value.multiplyMatrices(this.#lensEye.projectionMatrix, this.#lensEye.matrixWorldInverse);
		presenter.object.visible = false;
		this.#backdrop.visible = false;
		const calls = this.#renderer.info.autoReset;
		this.#batch.resize(REFLECTION.width, REFLECTION.height, 0.5);
		this.#renderer.setRenderTarget(this.#reflection);
		this.#renderer.clear();
		this.#renderer.render(this.#scene, this.#lensEye);
		this.#renderer.setRenderTarget(null);
		this.#renderer.info.autoReset = calls;
		this.#backdrop.visible = true;
		presenter.object.visible = true;
	}

	#lightOf({ states, placements }: TalkFrame): number {
		let [sum, count] = [0, 0];
		for (const hologram of this.#talk?.holograms ?? []) {
			if (hologram.shape.kind !== 'slab' || !hologram.shape.lattice) continue;
			const [state, place] = [states.get(hologram.id), placements.get(hologram.id)];
			sum += (state?.drawn ?? 0) * (place?.opacity ?? 0) * (1 - (place?.erased ?? 0));
			count++;
		}
		return count === 0 ? 0 : sum / count;
	}

	dispose() {
		this.#batch?.dispose();
		this.#presenter?.dispose();
		this.#reflection.dispose();
		this.#scene.environment?.dispose();
		this.#backdrop.dispose();
		(this.#tipGlow.material as SpriteMaterial).map?.dispose();
		this.#renderer.dispose();
	}
}
