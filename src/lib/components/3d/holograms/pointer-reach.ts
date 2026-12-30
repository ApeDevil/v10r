import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three';

export interface PointingArm {
	upper: Object3D;
	lower: Object3D;
	hand: Object3D;
	pointer: Object3D;
	sections: readonly { section: Object3D; stowed: number }[];
	tip: Object3D;
	travel: number;
}

const COMFORT = 0.8;
const NEAREST = 0.49;
const LONGEST = 0.9;
const POINTER_ROOM = 0.27;
const ROUNDS = 4;

const UP = new Vector3(0, 1, 0);

export function setWorldQuaternion(object: Object3D, wanted: Quaternion) {
	const above = new Quaternion();
	object.parent?.getWorldQuaternion(above);
	object.quaternion.copy(above.invert().multiply(wanted));
	object.updateMatrixWorld(true);
}

export function turnInWorld(object: Object3D, axis: Vector3, angle: number) {
	const now = object.getWorldQuaternion(new Quaternion());
	setWorldQuaternion(object, new Quaternion().setFromAxisAngle(axis, angle).multiply(now));
}

function bendLimb(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, pole: Vector3) {
	const root = upper.getWorldPosition(new Vector3());
	const [first, second] = [lower, end].map(
		(joint) => joint.position.length() * (joint.parent?.getWorldScale(new Vector3()).x ?? 1),
	);
	const way = target.clone().sub(root);
	const span = Math.min(Math.max(way.length(), (first + second) * NEAREST), (first + second) * LONGEST);
	way.normalize();
	const side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
	const forward = (first * first - second * second + span * span) / (2 * span);
	const out = Math.sqrt(Math.max(0, first * first - forward * forward));
	const elbow = root.clone().addScaledVector(way, forward).addScaledVector(side, out);
	const wrist = root.clone().addScaledVector(way, span);
	const upperWay = elbow.clone().sub(root).normalize();
	const lowerWay = wrist.clone().sub(elbow).normalize();
	const hinge = upperWay.clone().cross(lowerWay).normalize();
	for (const [bone, along] of [
		[upper, upperWay],
		[lower, lowerWay],
	] as const) {
		const basis = new Matrix4().makeBasis(hinge, along, hinge.clone().cross(along));
		setWorldQuaternion(bone, new Quaternion().setFromRotationMatrix(basis));
	}
}

export function keepHand([upper, lower, hand]: readonly Object3D[], place: Vector3, turn: Quaternion) {
	for (let round = 0; round < ROUNDS; round++) {
		for (const joint of [lower, upper]) {
			const root = joint.getWorldPosition(new Vector3());
			const now = hand.getWorldPosition(new Vector3()).sub(root).normalize();
			const wanted = place.clone().sub(root).normalize();
			const bend = new Quaternion().setFromUnitVectors(now, wanted);
			setWorldQuaternion(joint, bend.multiply(joint.getWorldQuaternion(new Quaternion())));
		}
	}
	setWorldQuaternion(hand, turn);
}

function aimHand({ hand, pointer }: PointingArm, target: Vector3) {
	const base = pointer.getWorldPosition(new Vector3());
	const now = UP.clone().applyQuaternion(pointer.getWorldQuaternion(new Quaternion()));
	const wanted = target.clone().sub(base).normalize();
	const turn = new Quaternion().setFromUnitVectors(now, wanted);
	setWorldQuaternion(hand, turn.multiply(hand.getWorldQuaternion(new Quaternion())));
}

function setExtension({ sections, travel, tip }: PointingArm, share: number) {
	for (const { section, stowed } of sections) section.position.y = stowed + share * travel;
	tip.updateWorldMatrix(true, false);
}

function extendTo(arm: PointingArm, target: Vector3): number {
	const base = arm.pointer.getWorldPosition(new Vector3());
	setExtension(arm, 0);
	const shortest = arm.tip.getWorldPosition(new Vector3()).distanceTo(base);
	setExtension(arm, 1);
	const longest = arm.tip.getWorldPosition(new Vector3()).distanceTo(base);
	const wanted = target.distanceTo(base);
	setExtension(arm, Math.min(1, Math.max(0, (wanted - shortest) / (longest - shortest))));
	return arm.tip.getWorldPosition(new Vector3()).distanceTo(target);
}

function backAway(wrist: Vector3, shoulder: Vector3, target: Vector3, nearest: number) {
	wrist.sub(shoulder).setLength(Math.max(nearest, wrist.length())).add(shoulder);
	if (wrist.distanceTo(target) >= POINTER_ROOM) return;
	const way = target.clone().sub(shoulder);
	const far = way.length();
	way.normalize();
	const span = wrist.distanceTo(shoulder);
	const forward = (far * far + span * span - POINTER_ROOM * POINTER_ROOM) / (2 * far);
	const down = UP.clone().addScaledVector(way, -UP.dot(way)).normalize();
	wrist
		.copy(shoulder)
		.addScaledVector(way, forward)
		.addScaledVector(down, -Math.sqrt(Math.max(0, span * span - forward * forward)));
}

export function reachTarget(arm: PointingArm, target: Vector3, pole: Vector3): number {
	const shoulder = arm.upper.getWorldPosition(new Vector3());
	const reach = arm.lower.position.length() + arm.hand.position.length();
	const way = target.clone().sub(shoulder);
	const far = way.length();
	way.normalize();
	const grip = arm.hand.quaternion.clone();
	const stretch = Math.min(COMFORT + Math.max(0, far - reach * 2.6) * 0.5, LONGEST);
	const wrist = shoulder
		.clone()
		.addScaledVector(way, Math.min(reach * stretch, far * 0.42))
		.addScaledVector(UP, -(0.09 + 0.2 * Math.max(0, way.y)) * Math.min(1, far / (reach * 2)));
	backAway(wrist, shoulder, target, reach * NEAREST);
	bendLimb(arm.upper, arm.lower, arm.hand, wrist, pole);
	arm.hand.quaternion.copy(grip);
	arm.hand.updateMatrixWorld(true);
	let missing = 0;
	for (let round = 0; round < ROUNDS; round++) {
		aimHand(arm, target);
		missing = extendTo(arm, target);
	}
	return missing;
}
