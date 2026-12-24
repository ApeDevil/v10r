import { BoxGeometry, Group, type Material, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { createMaterialCustomizer } from './material-customizer';

const material = (name: string, color = 0xffffff) => Object.assign(new MeshStandardMaterial({ color }), { name });

function model(...materials: MeshStandardMaterial[]) {
	const root = new Group();
	const meshes = materials.map((m) => new Mesh(new BoxGeometry(), m));
	root.add(...meshes);
	return { root, meshes };
}

const hexOf = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).color.getHex();
const noVariants = { getDependency: async () => material('unused'), assignFinalMaterial: () => {} };

function withVariants() {
	const shared = material('authored');
	const { root, meshes } = model(shared);
	meshes[0].userData.gltfExtensions = {
		KHR_materials_variants: {
			mappings: [
				{ material: 1, variants: [1] },
				{ material: 2, variants: [2] },
			],
		},
	};
	const arrivals: Record<number, (loaded: Material) => void> = {};
	const parser = {
		getDependency: (_type: string, index: number) =>
			new Promise<Material>((resolve) => {
				arrivals[index] = resolve;
			}),
		assignFinalMaterial: () => {},
	};
	return { mesh: meshes[0], shared, arrivals, customizer: createMaterialCustomizer(root, parser) };
}

describe('material customizer', () => {
	it('recolors only its own copies, never the cached model', () => {
		const shared = material('paint', 0x112233);
		const { root, meshes } = model(shared);
		createMaterialCustomizer(root, noVariants).applyColors([{ color: '#ff0000', targetMaterials: ['paint'] }]);
		expect(hexOf(meshes[0])).toBe(0xff0000);
		expect(shared.color.getHex()).toBe(0x112233);
	});

	it('returns a part to its authored color when the next choice targets another part', () => {
		const { root, meshes } = model(material('body', 0x111111), material('trim', 0x222222));
		const customizer = createMaterialCustomizer(root, noVariants);
		customizer.applyColors([{ color: '#ff0000', targetMaterials: ['body'] }]);
		customizer.applyColors([{ color: '#00ff00', targetMaterials: ['trim'] }]);
		expect(meshes.map(hexOf)).toEqual([0x111111, 0x00ff00]);
	});

	it('restores every material by identity, unnamed ones included', () => {
		const { root, meshes } = model(material('', 0x111111), material('', 0x222222));
		createMaterialCustomizer(root, noVariants).applyColors([]);
		expect(meshes.map(hexOf)).toEqual([0x111111, 0x222222]);
	});

	it('shows the variant chosen last, whatever order the materials load in', async () => {
		const { mesh, arrivals, customizer } = withVariants();
		const first = customizer.applyVariant(1);
		const second = customizer.applyVariant(2);
		arrivals[2](material('two'));
		await second;
		arrivals[1](material('one'));
		await first;
		expect((mesh.material as Material).name).toBe('two');
	});

	it('an unmapped variant goes back to the authored material', async () => {
		const { mesh, arrivals, customizer } = withVariants();
		const loading = customizer.applyVariant(1);
		arrivals[1](material('one'));
		await loading;
		await customizer.applyVariant(0);
		expect((mesh.material as Material).name).toBe('authored');
	});
});
