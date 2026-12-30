import {
	type AnimationAction,
	AnimationMixer,
	Box3,
	DoubleSide,
	Group,
	LoopOnce,
	type Mesh,
	type MeshStandardMaterial,
	type Object3D,
	Quaternion,
	TextureLoader,
	Vector3,
} from 'three';
import { GLTFLoader, type GLTFLoaderPlugin, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { eased, type PresenterCue } from '#lib/holograms/talk-timeline.ts';
import { keepHand, type PointingArm, reachTarget, turnInWorld } from './pointer-reach.ts';

const CLIPS = {
	idle: 'idle',
	retrieve: 'pointer_retrieve',
	hold: 'pointer_hold',
	point: 'pointer_point',
	store: 'pointer_store',
} as const;
type Clip = keyof typeof CLIPS;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const POCKETED_ARM = ['upper_arm_R', 'forearm_R', 'hand_R'] as const;
const ARM_JOINTS = ['upper_arm_L', 'forearm_L', 'hand_L'] as const;
const LOOKING: readonly (readonly [joint: string, share: number])[] = [
	['neck_02', 0.1],
	['neck_04', 0.12],
	['neck_06', 0.13],
	['neck_08', 0.15],
	['head', 0.5],
];
const LEANING = ['spine_04', 'spine_06', 'chest'] as const;
const FURTHEST_LOOK = 1.05;
const FURTHEST_LEAN = 0.28;
const SETTLE = 0.35;
const FADE = 0.16;
const LINING_LIGHT = 0.08;
const RELAXED_LENGTH = 0.45;
const POINTER_GLOW = 1.4;
const SECTION_TRAVEL = 0.16474;

const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const limited = (value: number, most: number) => Math.min(most, Math.max(-most, value));

function asImageElements(parser: GLTFParser): GLTFLoaderPlugin {
	parser.textureLoader = new TextureLoader(parser.options.manager);
	return { name: 'V10R_image_elements' };
}

function shadeLining(material: MeshStandardMaterial) {
	material.onBeforeCompile = (shader) => {
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <opaque_fragment>',
			`if (!gl_FrontFacing) outgoingLight *= ${LINING_LIGHT};
			#include <opaque_fragment>`,
		);
	};
}

export class VeloPresenter {
	readonly object = new Group();
	missing = 0;
	readonly lens: Mesh | undefined;
	readonly #joints = new Map<string, Object3D>();
	readonly #animated: { object: Object3D; position: Vector3; quaternion: Quaternion }[] = [];
	readonly #mixer: AnimationMixer;
	readonly #actions = new Map<Clip, AnimationAction>();
	readonly #arm: PointingArm;
	readonly #tip = new Vector3();
	readonly #snout: Vector3;

	private constructor(figure: Group, clips: readonly import('three').AnimationClip[]) {
		this.object.add(figure);
		figure.traverse((part) => {
			this.#joints.set(part.name, part);
			const mesh = part as Mesh;
			if (!mesh.isMesh) return;
			mesh.frustumCulled = false;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			const material = mesh.material as MeshStandardMaterial;
			if (material.side === DoubleSide) shadeLining(material);
			if (material.name === 'pointer_light') material.emissiveIntensity = POINTER_GLOW;
		});
		figure.updateMatrixWorld(true);
		this.#snout = AHEAD.clone().applyQuaternion(this.#joint('head').getWorldQuaternion(new Quaternion()).invert());
		this.lens = figure.getObjectByName('lens') as Mesh | undefined;
		this.#mixer = new AnimationMixer(figure);
		for (const [stance, name] of Object.entries(CLIPS) as [Clip, string][]) {
			const clip = clips.find((c) => c.name === name);
			if (!clip) throw new Error(`The figure has no movement "${name}"`);
			const action = this.#mixer.clipAction(clip);
			if (stance !== 'idle' && stance !== 'hold') {
				action.setLoop(LoopOnce, 1);
				action.clampWhenFinished = true;
			}
			action.play();
			this.#actions.set(stance, action);
		}
		figure.traverse((object) => {
			this.#animated.push({ object, position: object.position.clone(), quaternion: object.quaternion.clone() });
		});
		this.#arm = {
			upper: this.#joint('upper_arm_L'),
			lower: this.#joint('forearm_L'),
			hand: this.#joint('hand_L'),
			pointer: this.#joint('pointer'),
			sections: [1, 2, 3, 4].map((i) => {
				const section = this.#joint(`pointer_section_${i}`);
				return { section, stowed: section.position.y };
			}),
			tip: this.#joint('pointer_tip'),
			travel: SECTION_TRAVEL,
		};
	}

	static async load(source: string | ArrayBuffer): Promise<VeloPresenter> {
		const loader = new GLTFLoader().register(asImageElements);
		const { scene, animations } = await (typeof source === 'string'
			? loader.loadAsync(source)
			: loader.parseAsync(source, ''));
		return new VeloPresenter(scene, animations);
	}

	#joint(name: string): Object3D {
		const joint = this.#joints.get(name);
		if (!joint) throw new Error(`The figure has no part "${name}"`);
		return joint;
	}

	get tip(): Vector3 {
		return this.#arm.tip.getWorldPosition(this.#tip);
	}

	get lensCenter(): Vector3 {
		return new Box3().setFromObject(this.lens ?? this.object).getCenter(new Vector3());
	}

	#play(weights: Partial<Record<Clip, number>>, cue: PresenterCue, seconds: number) {
		for (const { object, position, quaternion } of this.#animated) {
			object.position.copy(position);
			object.quaternion.copy(quaternion);
		}
		const moments: Record<Clip, (duration: number) => number> = {
			idle: (duration) => seconds % duration,
			hold: (duration) => cue.aloft % duration,
			point: (duration) => duration,
			retrieve: (duration) => cue.progress * duration,
			store: (duration) => cue.progress * duration,
		};
		for (const [clip, action] of this.#actions) {
			action.enabled = true;
			action.paused = false;
			action.setEffectiveWeight(weights[clip] ?? 0);
			action.time = moments[clip](action.getClip().duration);
		}
		this.#mixer.update(0);
		for (const { object, position, quaternion } of this.#animated) {
			position.copy(object.position);
			quaternion.copy(object.quaternion);
		}
	}

	pose(cue: PresenterCue, seconds: number, viewer: Vector3) {
		const pocketed = cue.stance === 'idle';
		this.#joint('pointer').visible = !pocketed;
		this.#joint('pointer_stored').visible = pocketed;
		if (cue.stance === 'idle') this.#play({ idle: 1 }, cue, seconds);
		else if (cue.stance === 'retrieve') {
			const begun = eased(cue.progress / FADE);
			this.#play({ idle: 1 - begun, retrieve: begun }, cue, seconds);
		} else if (cue.stance === 'store') {
			const begun = eased(cue.progress / FADE);
			const ending = eased((cue.progress - 1 + FADE) / FADE);
			this.#play({ hold: 1 - begun, store: begun - ending, idle: ending }, cue, seconds);
			this.#shorten(1 - begun);
		} else {
			const pointing = cue.hold * eased(cue.aloft / SETTLE);
			this.#play({ hold: 1 - pointing, point: pointing }, cue, seconds);
			this.#shorten(eased(cue.aloft / SETTLE));
		}
		this.object.updateMatrixWorld(true);

		this.missing = 0;
		const target = cue.tip && new Vector3(...cue.tip);
		if (target) {
			this.#lean(target, cue.hold);
			this.#reach(target, cue.hold);
		}
		this.#look(target, cue.hold, viewer, seconds);
	}

	#shorten(amount: number) {
		for (const { section, stowed } of this.#arm.sections)
			section.position.y = stowed + (section.position.y - stowed) * (1 - amount * (1 - RELAXED_LENGTH));
	}

	#lean(target: Vector3, amount: number) {
		const shoulder = this.#arm.upper.getWorldPosition(new Vector3());
		const way = target.clone().sub(shoulder);
		const heading = Math.atan2(way.x, way.z);
		const yaw = limited(wrapped(heading - this.object.rotation.y - 0.35), 0.32) * amount;
		const far = Math.max(0, way.length() - 0.95);
		const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
		const across = UP.clone().cross(forward).normalize();
		const pocketed = POCKETED_ARM.map((joint) => this.#joint(joint));
		const place = pocketed[2].getWorldPosition(new Vector3());
		const turn = pocketed[2].getWorldQuaternion(new Quaternion());
		for (const joint of LEANING) {
			turnInWorld(this.#joint(joint), UP, yaw / LEANING.length);
			turnInWorld(this.#joint(joint), across, (Math.min(FURTHEST_LEAN, far * 0.9) * amount) / LEANING.length);
		}
		keepHand(pocketed, place, turn);
	}

	#reach(target: Vector3, amount: number) {
		const before = ARM_JOINTS.map((joint) => this.#joint(joint).quaternion.clone());
		const slid = this.#arm.sections.map(({ section }) => section.position.y);
		const pole = new Vector3(0.55, -1, -0.45).transformDirection(this.object.matrixWorld);
		const missing = reachTarget(this.#arm, target, pole);
		if (amount >= 1) {
			this.missing = missing;
			return;
		}
		for (const [i, joint] of ARM_JOINTS.entries())
			this.#joint(joint).quaternion.copy(before[i].slerp(this.#joint(joint).quaternion, amount));
		for (const [i, { section }] of this.#arm.sections.entries())
			section.position.y = slid[i] + (section.position.y - slid[i]) * amount;
		this.object.updateMatrixWorld(true);
	}

	#look(target: Vector3 | undefined, amount: number, viewer: Vector3, seconds: number) {
		const head = this.#joint('head').getWorldPosition(new Vector3());
		const aim = (at: Vector3) => {
			const way = at.clone().sub(head);
			return [wrapped(Math.atan2(way.x, way.z) - this.object.rotation.y), Math.atan2(way.y, Math.hypot(way.x, way.z))];
		};
		const [viewerYaw, viewerPitch] = aim(viewer);
		const [yaw, pitch] = target ? aim(target) : [viewerYaw, viewerPitch];
		const settled = eased(amount);
		const facing = this.#snout.clone().applyQuaternion(this.#joint('head').getWorldQuaternion(new Quaternion()));
		const faced = wrapped(Math.atan2(facing.x, facing.z) - this.object.rotation.y);
		const turn =
			limited(viewerYaw * 0.75 + (yaw * 0.6 - viewerYaw * 0.75) * settled, FURTHEST_LOOK) +
			Math.sin(seconds * 0.7) * 0.02 -
			faced;
		const nod =
			limited(viewerPitch * 0.4 + (pitch * 0.3 - viewerPitch * 0.4) * settled, 0.35) + Math.sin(seconds * 1.1) * 0.012;
		const across = new Vector3(
			Math.cos(this.object.rotation.y + faced + turn),
			0,
			-Math.sin(this.object.rotation.y + faced + turn),
		);
		for (const [joint, share] of LOOKING) {
			turnInWorld(this.#joint(joint), UP, turn * share);
			turnInWorld(this.#joint(joint), across, -nod * share);
		}
	}

	dispose() {
		this.#mixer.stopAllAction();
		this.object.traverse((part) => {
			const mesh = part as Mesh;
			if (!mesh.isMesh) return;
			mesh.geometry.dispose();
			for (const material of [mesh.material].flat() as MeshStandardMaterial[]) {
				material.map?.dispose();
				material.normalMap?.dispose();
				material.dispose();
			}
		});
	}
}
