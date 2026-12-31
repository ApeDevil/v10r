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
import type { HologramFrame } from '#lib/holograms/hologram-placement.ts';
import { eased } from '#lib/holograms/pace.ts';
import type { PresenterCue } from '#lib/holograms/talk-timeline.ts';
import { keepHand, type PointingArm, reachTarget, turnInWorld } from './pointer-reach.ts';

/** The movements in which Velo leads the pointer; the others keep his head and arms as they were animated. */
const LED = new Set(['pointer_hold', 'lunge_hold']);
const RELAXED = new Set(['idle', 'carry', 'inspect', 'balance']);
const HOLD = 'pointer_hold';
const GRIP = 'pointer_point';
const FEET = ['toes_L', 'toes_R'] as const;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const FINGERTIP = 'fingertip_socket_R';
const WIDEST_WORD = 0.18;
const FREE_ARM = ['upper_arm_R', 'forearm_R', 'hand_R'] as const;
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
const FURTHEST_NOD = 0.8;
const TURNS_HEAD = 0.8;
const NODS_HEAD = 0.4;
const FURTHEST_LEAN = 0.46;
const LEANS_TO_PRESS = 3.4;
const FURTHEST_PRESS = 0.8;
const SETTLE = 0.35;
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
	readonly #actions = new Map<string, AnimationAction>();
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
		for (const clip of clips) {
			const action = this.#mixer.clipAction(clip);
			if (!clip.userData.loop) {
				action.setLoop(LoopOnce, 1);
				action.clampWhenFinished = true;
			}
			action.play();
			this.#actions.set(clip.name, action);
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

	get feet(): Vector3[] {
		return FEET.map((name) => this.#joint(name).getWorldPosition(new Vector3()));
	}

	get heart(): Vector3 {
		return this.#joint('chest').getWorldPosition(new Vector3());
	}

	/** Stands upside down below the floor, for the floor to reflect. */
	set mirrored(mirrored: boolean) {
		this.object.scale.y = mirrored ? -1 : 1;
		this.object.updateMatrixWorld(true);
		this.object.traverse((part) => {
			part.receiveShadow = !mirrored;
		});
	}

	/** Where a prop rests on the figure in its present pose. */
	socket(name: string): HologramFrame {
		const { elements: e } = this.#joint(name).matrixWorld;
		return {
			x: [e[0], e[1], e[2]],
			y: [e[4], e[5], e[6]],
			z: [e[8], e[9], e[10]],
			origin: [e[12], e[13], e[14]],
		};
	}

	#play({ acts, hold }: PresenterCue) {
		for (const { object, position, quaternion } of this.#animated) {
			object.position.copy(position);
			object.quaternion.copy(quaternion);
		}
		for (const action of this.#actions.values()) action.setEffectiveWeight(0);
		const show = (clip: string, seconds: number, share: number) => {
			const action = this.#actions.get(clip);
			if (!action) throw new Error(`The figure has no movement "${clip}"`);
			const { duration, userData } = action.getClip();
			action.enabled = true;
			action.paused = false;
			action.setEffectiveWeight(share);
			action.time = userData.loop ? seconds % duration : Math.min(seconds, duration);
		};
		for (const { clip, seconds, share } of acts) {
			const gripped = clip === HOLD ? hold : 0;
			show(clip, seconds, share * (1 - gripped));
			if (gripped > 0) show(GRIP, Number.POSITIVE_INFINITY, share * gripped);
		}
		this.#mixer.update(0);
		for (const { object, position, quaternion } of this.#animated) {
			position.copy(object.position);
			quaternion.copy(object.quaternion);
		}
	}

	pose(cue: PresenterCue, seconds: number, viewer: Vector3) {
		this.#joint('pointer').visible = cue.pointing;
		this.#joint('pointer_stored').visible = !cue.pointing;
		this.#play(cue);
		const shareOf = (clips: ReadonlySet<string>) =>
			cue.acts.reduce((sum, { clip, share }) => sum + (clips.has(clip) ? share : 0), 0);
		const led = shareOf(LED);
		if (cue.pointing) this.#shorten(led * eased(cue.aloft / SETTLE));
		this.object.updateMatrixWorld(true);

		this.missing = 0;
		const target = cue.tip && new Vector3(...cue.tip);
		if (target) {
			this.#lean(target, cue.hold);
			this.#reach(target, cue.hold);
		}
		if (cue.press) this.#press(cue.press);
		this.#speak(cue.speaking);
		this.#look(target, cue, viewer, seconds, Math.max(led, shareOf(RELAXED), cue.hold));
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
		const pocketed = FREE_ARM.map((joint) => this.#joint(joint));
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

	#press({ at, hold }: NonNullable<PresenterCue['press']>) {
		const arm = FREE_ARM.map((joint) => this.#joint(joint));
		const finger = this.#joint(FINGERTIP);
		const target = new Vector3(...at);
		const turn = arm[2].getWorldQuaternion(new Quaternion());
		const gap = () => target.clone().sub(finger.getWorldPosition(new Vector3()));
		const resting = arm.map((joint) => joint.quaternion.clone());
		const place = arm[2].getWorldPosition(new Vector3()).add(gap());
		keepHand(arm, place, turn);
		const short = gap();
		for (const [i, joint] of arm.entries()) joint.quaternion.copy(resting[i]);
		this.object.updateMatrixWorld(true);
		const ahead = target.clone().sub(this.heart).setY(0);
		const across = UP.clone().cross(ahead).normalize();
		const lean = Math.min(FURTHEST_PRESS, short.length() * LEANS_TO_PRESS) * hold;
		for (const joint of LEANING) turnInWorld(this.#joint(joint), across, lean / LEANING.length);
		const hand = arm[2].getWorldPosition(new Vector3());
		keepHand(arm, hand.lerp(place, hold), turn);
		if (hold >= 1) this.missing = gap().length();
	}

	#speak(loudness: number) {
		if (loudness > 0) this.#joint('jaw').rotateY(-loudness * WIDEST_WORD);
	}

	#look(target: Vector3 | undefined, { gaze, hold }: PresenterCue, viewer: Vector3, seconds: number, share: number) {
		if (share <= 0) return;
		const head = this.#joint('head').getWorldPosition(new Vector3());
		const bodily = this.object.rotation.y;
		const aim = (at: Vector3) => {
			const way = at.clone().sub(head);
			return [
				limited(wrapped(Math.atan2(way.x, way.z) - bodily), FURTHEST_LOOK),
				limited(Math.atan2(way.y, Math.hypot(way.x, way.z)), FURTHEST_NOD),
			];
		};
		const placeOf = (at: PresenterCue['gaze']['to']) => (at === 'viewer' ? viewer : new Vector3(...at));
		const mixed = ([a, b]: number[], [c, d]: number[], t: number) => [a + (c - a) * t, b + (d - b) * t];
		const free = mixed(aim(placeOf(gaze.from)), aim(placeOf(gaze.to)), gaze.share);
		const [yaw, pitch] = target ? mixed(free, aim(target), eased(hold)) : free;
		const facing = this.#snout.clone().applyQuaternion(this.#joint('head').getWorldQuaternion(new Quaternion()));
		const faced = wrapped(Math.atan2(facing.x, facing.z) - bodily);
		const turn = (yaw * TURNS_HEAD + Math.sin(seconds * 0.7) * 0.02 - faced) * share;
		const nod = (pitch * NODS_HEAD + Math.sin(seconds * 1.1) * 0.012) * share;
		const heading = bodily + faced + turn;
		const across = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
		for (const [joint, part] of LOOKING) {
			turnInWorld(this.#joint(joint), UP, turn * part);
			turnInWorld(this.#joint(joint), across, -nod * part);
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
				material.aoMap?.dispose();
				material.roughnessMap?.dispose();
				material.dispose();
			}
		});
	}
}
