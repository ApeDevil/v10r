import {
	type AnimationAction,
	AnimationMixer,
	Box3,
	Group,
	LoopOnce,
	type Mesh,
	type MeshStandardMaterial,
	type Object3D,
	type Quaternion,
	Vector3,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { eased, type PresenterCue } from '#lib/holograms/talk-timeline.ts';
import { type PointingArm, reachTarget, setExtension, turnInWorld } from './pointer-reach.ts';
import { standInPointer, standInPose } from './velo-stand-in.ts';

const CLIPS = {
	idle: 'idle',
	retrieve: 'pointer_retrieve',
	hold: 'pointer_hold',
	point: 'pointer_point',
	store: 'pointer_store',
} as const;
type Clip = keyof typeof CLIPS;

const UP = new Vector3(0, 1, 0);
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

const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const limited = (value: number, most: number) => Math.min(most, Math.max(-most, value));

export class VeloPresenter {
	readonly object = new Group();
	missing = 0;
	readonly lens: Mesh | undefined;
	readonly #joints = new Map<string, Object3D>();
	readonly #rest: { object: Object3D; position: Vector3; quaternion: Quaternion }[] = [];
	readonly #mixer: AnimationMixer;
	readonly #actions: Partial<Record<Clip, AnimationAction>> = {};
	readonly #arm: PointingArm;
	readonly #tip = new Vector3();

	private constructor(figure: Group, clips: readonly import('three').AnimationClip[]) {
		this.object.add(figure);
		figure.traverse((part) => {
			this.#joints.set(part.name, part);
			const mesh = part as Mesh;
			if (!mesh.isMesh) return;
			mesh.frustumCulled = false;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
		});
		if (!this.#joints.has('pointer')) {
			standInPointer(this.#joint('hand_L'));
			this.#joint('hand_L').traverse((part) => this.#joints.set(part.name, part));
		}
		this.lens = figure.getObjectByName('lens') as Mesh | undefined;
		this.#mixer = new AnimationMixer(figure);
		for (const [stance, name] of Object.entries(CLIPS) as [Clip, string][]) {
			const clip = clips.find((c) => c.name === name);
			if (!clip) continue;
			const action = this.#mixer.clipAction(clip);
			if (stance === 'retrieve' || stance === 'store') {
				action.setLoop(LoopOnce, 1);
				action.clampWhenFinished = true;
			}
			action.play();
			this.#actions[stance] = action;
		}
		if (clips.length === 0) standInPose(this.object, (name) => this.#joint(name));
		figure.traverse((object) => {
			this.#rest.push({ object, position: object.position.clone(), quaternion: object.quaternion.clone() });
		});
		this.#arm = {
			upper: this.#joint('upper_arm_L'),
			lower: this.#joint('forearm_L'),
			hand: this.#joint('hand_L'),
			pointer: this.#joint('pointer'),
			sections: [1, 2, 3, 4].map((i) => this.#joint(`pointer_section_${i}`)),
			tip: this.#joint('pointer_tip'),
			travel: 0.16,
		};
	}

	static async load(source: string | ArrayBuffer): Promise<VeloPresenter> {
		const loader = new GLTFLoader();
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
		for (const [stance, action] of Object.entries(this.#actions) as [Clip, AnimationAction][]) {
			const { duration } = action.getClip();
			action.enabled = true;
			action.paused = false;
			action.setEffectiveWeight(weights[stance] ?? 0);
			if (stance === 'retrieve' || stance === 'store')
				action.time = cue.stance === stance ? cue.progress * duration : 0;
			else action.time = (stance === 'idle' ? seconds : cue.aloft) % duration;
		}
		this.#mixer.update(0);
	}

	pose(cue: PresenterCue, seconds: number, viewer: Vector3) {
		for (const { object, position, quaternion } of this.#rest) {
			object.position.copy(position);
			object.quaternion.copy(quaternion);
		}
		const started = eased(cue.aloft / SETTLE);
		if (cue.stance === 'idle') this.#play({ idle: 1 }, cue, seconds);
		else if (cue.stance === 'retrieve') this.#play({ retrieve: 1 }, cue, seconds);
		else if (cue.stance === 'store') this.#play({ store: 1 }, cue, seconds);
		else this.#play({ hold: 1 - cue.hold * started, point: cue.hold * started }, cue, seconds);

		const breath = Math.sin(seconds * 1.5);
		this.#joint('spine_05').rotation.x -= breath * 0.007;
		this.#joint('neck_01').rotation.x += breath * 0.006;
		this.object.updateMatrixWorld(true);

		if (this.#actions.hold === undefined) {
			const out =
				cue.stance === 'retrieve'
					? eased(cue.progress * 1.6 - 0.6)
					: cue.stance === 'store'
						? 1 - eased(cue.progress * 1.4)
						: cue.stance === 'idle'
							? 0
							: 1;
			setExtension(this.#arm, out * 0.55);
		}
		this.missing = 0;
		const target = cue.tip && new Vector3(...cue.tip);
		if (target) {
			this.#lean(target, cue.hold);
			this.#reach(target, cue.hold);
		}
		this.#look(target, cue.hold, viewer, seconds);
	}

	#lean(target: Vector3, amount: number) {
		const shoulder = this.#arm.upper.getWorldPosition(new Vector3());
		const way = target.clone().sub(shoulder);
		const heading = Math.atan2(way.x, way.z);
		const yaw = limited(wrapped(heading - this.object.rotation.y - 0.35), 0.32) * amount;
		const far = Math.max(0, way.length() - 0.95);
		const forward = new Vector3(Math.sin(heading), 0, Math.cos(heading));
		const across = UP.clone().cross(forward).normalize();
		for (const joint of LEANING) {
			turnInWorld(this.#joint(joint), UP, yaw / LEANING.length);
			turnInWorld(this.#joint(joint), across, (Math.min(FURTHEST_LEAN, far * 0.9) * amount) / LEANING.length);
		}
	}

	#reach(target: Vector3, amount: number) {
		const before = ARM_JOINTS.map((joint) => this.#joint(joint).quaternion.clone());
		const slid = this.#arm.sections.map((section) => section.position.y);
		const pole = new Vector3(0.55, -1, -0.45).transformDirection(this.object.matrixWorld);
		const missing = reachTarget(this.#arm, target, pole);
		if (amount >= 1) {
			this.missing = missing;
			return;
		}
		for (const [i, joint] of ARM_JOINTS.entries())
			this.#joint(joint).quaternion.copy(before[i].slerp(this.#joint(joint).quaternion, amount));
		for (const [i, section] of this.#arm.sections.entries())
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
		const turn =
			limited(viewerYaw * 0.75 + (yaw * 0.6 - viewerYaw * 0.75) * settled, FURTHEST_LOOK) +
			Math.sin(seconds * 0.7) * 0.02;
		const nod =
			limited(viewerPitch * 0.4 + (pitch * 0.3 - viewerPitch * 0.4) * settled, 0.35) + Math.sin(seconds * 1.1) * 0.012;
		const across = new Vector3(Math.cos(this.object.rotation.y + turn), 0, -Math.sin(this.object.rotation.y + turn));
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
			for (const material of [mesh.material].flat() as MeshStandardMaterial[]) material.dispose();
		});
	}
}
