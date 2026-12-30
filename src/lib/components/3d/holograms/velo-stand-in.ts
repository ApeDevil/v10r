import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3 } from 'three';
import { bendLimb } from './pointer-reach.ts';

export function standInPointer(hand: Object3D) {
	const grey = new MeshStandardMaterial({ color: 0x222428, roughness: 0.7 });
	const steel = new MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.25, metalness: 1 });
	const rod = (r: number, l: number, m: MeshStandardMaterial) => {
		const mesh = new Mesh(new CylinderGeometry(r, r, l, 14), m);
		mesh.position.y = l / 2;
		mesh.castShadow = true;
		return mesh;
	};
	const pointer = new Group();
	pointer.name = 'pointer';
	pointer.position.set(0, 0.075, 0.028);
	pointer.rotation.set(0, 0, 0.95);
	const grip = rod(0.0125, 0.15, grey);
	grip.position.y = 0.02;
	pointer.add(grip);
	let last: Object3D = pointer;
	[0.0088, 0.0068, 0.005, 0.0034].forEach((r, i) => {
		const s = new Group();
		s.name = `pointer_section_${i + 1}`;
		const m = rod(r, 0.162, steel);
		m.position.y = i === 0 ? 0.02 : 0.01;
		s.add(m);
		last.add(s);
		last = s;
	});
	const tip = new Group();
	tip.name = 'pointer_tip';
	tip.position.y = 0.1;
	const light = new Mesh(
		new SphereGeometry(0.006, 12, 8),
		new MeshStandardMaterial({ color: 0x66f0ff, emissive: 0x66f0ff, emissiveIntensity: 2 }),
	);
	tip.add(light);
	last.add(tip);
	hand.add(pointer);
}

export function standInPose(root: Object3D, find: (n: string) => Object3D) {
	const put = (side: 'L' | 'R', at: Vector3, pole: Vector3) => {
		root.updateMatrixWorld(true);
		bendLimb(
			find(`upper_arm_${side}`),
			find(`forearm_${side}`),
			find(`hand_${side}`),
			root.localToWorld(at),
			pole.transformDirection(root.matrixWorld),
		);
	};
	put('R', new Vector3(-0.1, 0.9, 0.13), new Vector3(-1, -0.4, -0.6));
	put('L', new Vector3(0.33, 1.0, 0.2), new Vector3(0.7, -1, -0.5));
	for (const f of ['I', 'II', 'III'])
		for (const i of [1, 2, 3]) {
			const j = root.getObjectByName(`finger_${f}_${i}_L`);
			if (j) j.rotation.x += f === 'I' ? 0.5 : 0.75;
		}
}
