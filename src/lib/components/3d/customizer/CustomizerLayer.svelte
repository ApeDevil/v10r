<script lang="ts">
import { useThrelte } from '@threlte/core';
import { onDestroy } from 'svelte';
import {
	type Bone,
	BoxGeometry,
	ConeGeometry,
	CylinderGeometry,
	DoubleSide,
	Mesh,
	MeshStandardMaterial,
	type Object3D,
	SphereGeometry,
	Vector3,
} from 'three';
import type { Accessory, CustomizationConfig, CustomizationState } from '#lib/3d/customization.ts';
import { createMaterialCustomizer, type VariantParser } from '#lib/3d/material-customizer.ts';

interface Props {
	scene: Object3D;
	parser: VariantParser;
	config: CustomizationConfig;
	currentState: CustomizationState;
}

let { scene, parser, config, currentState }: Props = $props();

const { invalidate } = useThrelte();

// svelte-ignore state_referenced_locally
const materials = createMaterialCustomizer(scene, parser);

function applyPartVisibility(root: Object3D, objectNames: string[], visible: boolean) {
	for (const name of objectNames) {
		const obj = root.getObjectByName(name);
		if (obj) obj.visible = visible;
	}
	invalidate();
}

/**
 * Find all meshes matching a name. Handles multi-primitive GLTF meshes where
 * Three.js creates a Group "Name" with child meshes "Name_0", "Name_1", etc.
 * Returns meshes with exact match OR prefix match (name + "_").
 */
function findMeshesByName(root: Object3D, name: string): Mesh[] {
	const meshes: Mesh[] = [];
	root.traverse((child) => {
		if (!('isMesh' in child && child.isMesh)) return;
		if (child.name === name || child.name.startsWith(`${name}_`)) {
			meshes.push(child as Mesh);
		}
	});
	return meshes;
}

function applyMorphTarget(root: Object3D, meshName: string, targetName: string, value: number) {
	const meshes = findMeshesByName(root, meshName);
	if (meshes.length === 0) {
		if (import.meta.env.DEV) {
			console.warn(`[CustomizerLayer] No meshes found for "${meshName}".`);
		}
		return;
	}
	let applied = false;
	for (const mesh of meshes) {
		if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue;
		const index = mesh.morphTargetDictionary[targetName];
		if (index !== undefined) {
			mesh.morphTargetInfluences[index] = value;
			applied = true;
		}
	}
	if (applied) {
		invalidate();
	} else if (import.meta.env.DEV) {
		console.warn(`[CustomizerLayer] Morph target "${targetName}" not found on any "${meshName}" mesh.`);
	}
}

const GEOMETRY_FACTORIES = {
	cone: (args: number[]) => new ConeGeometry(...(args as [number, number, number])),
	box: (args: number[]) => new BoxGeometry(...(args as [number, number, number])),
	sphere: (args: number[]) => new SphereGeometry(...(args as [number, number, number])),
	cylinder: (args: number[]) => new CylinderGeometry(...(args as [number, number, number, number])),
} as const;

const attachedMeshes = new Map<string, { mesh: Mesh; bone: Bone }>();

function attachAccessory(root: Object3D, boneName: string, accessory: Accessory) {
	detachAccessory(accessory.id);

	let bone: Bone | undefined;
	root.traverse((child) => {
		if ('isBone' in child && child.isBone && child.name === boneName) {
			bone = child as Bone;
		}
	});
	if (!bone) {
		if (import.meta.env.DEV) {
			console.warn(`[CustomizerLayer] Bone "${boneName}" not found for accessory "${accessory.id}".`);
		}
		return;
	}

	const factory = GEOMETRY_FACTORIES[accessory.geometry];
	if (!factory) return;

	const geometry = factory(accessory.geometryArgs);
	const material = new MeshStandardMaterial({ color: accessory.color, side: DoubleSide });
	const mesh = new Mesh(geometry, material);

	// Compensate for the bone's world scale so accessories render at
	// the intended size regardless of the skeleton's coordinate system.
	const boneScale = bone.getWorldScale(new Vector3());
	const invScale = new Vector3(1 / boneScale.x, 1 / boneScale.y, 1 / boneScale.z);

	if (accessory.offset) {
		mesh.position.set(...accessory.offset).multiply(invScale);
	}
	if (accessory.rotation) mesh.rotation.set(...accessory.rotation);

	if (accessory.scale) {
		invScale.multiply(new Vector3(...accessory.scale));
	}
	mesh.scale.copy(invScale);

	bone.add(mesh);
	attachedMeshes.set(accessory.id, { mesh, bone });
	invalidate();
}

function detachAccessory(id: string) {
	const entry = attachedMeshes.get(id);
	if (!entry) return;
	entry.bone.remove(entry.mesh);
	entry.mesh.geometry.dispose();
	(entry.mesh.material as MeshStandardMaterial).dispose();
	attachedMeshes.delete(id);
	invalidate();
}

$effect(() => {
	const chosen = (config.materialGroups ?? []).flatMap(
		(group) => group.options.find((o) => o.id === currentState.materials[group.id]) ?? [],
	);
	const variant = chosen.findLast((o) => o.method === 'khr-variant')?.variantIndex;
	if (variant !== undefined) void materials.applyVariant(variant).then(invalidate);
	materials.applyColors(
		chosen.flatMap(({ method, color, targetMaterials }) =>
			method === 'color-override' && targetMaterials ? { color, targetMaterials } : [],
		),
	);
	invalidate();
});

$effect(() => {
	if (!config.toggleableParts) return;
	for (const part of config.toggleableParts) {
		const visible = currentState.partVisibility[part.id] ?? part.defaultVisible;
		applyPartVisibility(scene, part.objectNames, visible);
	}
});

$effect(() => {
	if (!config.morphTargetGroups) return;
	for (const group of config.morphTargetGroups) {
		for (const target of group.targets) {
			const key = `${group.meshName}.${target.name}`;
			const value = currentState.morphValues[key] ?? target.default;
			applyMorphTarget(scene, group.meshName, target.name, value);
		}
	}
});

$effect(() => {
	if (!config.attachmentPoints) return;
	for (const point of config.attachmentPoints) {
		for (const acc of point.accessories) {
			const shouldAttach = currentState.accessories[acc.id] ?? false;
			const isAttached = attachedMeshes.has(acc.id);
			if (shouldAttach && !isAttached) {
				attachAccessory(scene, point.boneName, acc);
			} else if (!shouldAttach && isAttached) {
				detachAccessory(acc.id);
			}
		}
	}
});

onDestroy(() => {
	for (const [id] of attachedMeshes) {
		detachAccessory(id);
	}
});
</script>
