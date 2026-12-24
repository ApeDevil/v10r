import { type Color, type Material, type Mesh, MeshStandardMaterial, type Object3D } from 'three';

export interface VariantParser {
	getDependency(type: string, index: number): Promise<Material>;
	assignFinalMaterial(mesh: Object3D): void;
}

export interface ColorOverride {
	color: string;
	targetMaterials: string[];
}

interface VariantMapping {
	material: number;
	variants: number[];
}

export function createMaterialCustomizer(root: Object3D, parser: VariantParser) {
	const ownMaterials = new Map<Mesh, Mesh['material']>();
	const authoredColors = new Map<MeshStandardMaterial, Color>();
	const variantWanted = new Map<Mesh, number>();

	root.traverse((child) => {
		if (!(child as Mesh).isMesh) return;
		const mesh = child as Mesh;
		mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
		ownMaterials.set(mesh, mesh.material);
		for (const material of [mesh.material].flat()) {
			if (material instanceof MeshStandardMaterial) authoredColors.set(material, material.color.clone());
		}
	});

	return {
		async applyVariant(variant: number): Promise<void> {
			await Promise.all(
				[...ownMaterials].map(async ([mesh, own]) => {
					const mappings: VariantMapping[] | undefined = mesh.userData.gltfExtensions?.KHR_materials_variants?.mappings;
					if (!mappings) return;
					variantWanted.set(mesh, variant);
					const mapping = mappings.find(({ variants }) => variants.includes(variant));
					const material = mapping ? await parser.getDependency('material', mapping.material) : own;
					if (variantWanted.get(mesh) !== variant) return;
					mesh.material = material;
					if (mapping) parser.assignFinalMaterial(mesh);
				}),
			);
		},

		applyColors(overrides: ColorOverride[]) {
			for (const [material, authoredColor] of authoredColors) {
				const override = overrides.findLast(({ targetMaterials }) => targetMaterials.includes(material.name));
				if (override) material.color.set(override.color);
				else material.color.copy(authoredColor);
			}
		},
	};
}
