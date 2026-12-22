import { describe, expect, it } from 'vitest';
import { buildWorld, codeBody, type WorldShape } from './fixture-world.ts';

const shape: WorldShape = {
	available: 6,
	featureBytes: 4_000,
	sharedFraction: 0.5,
	contextSize: 3,
	commonCount: 1,
	initWork: 10,
	idleWork: false,
	suspendAfterSteps: 4,
	suspendAfterMs: 1000,
	changedFeatures: [],
};

describe('buildWorld', () => {
	it('generates code of about the requested size', () => {
		const bytes = Buffer.byteLength(codeBody('f0', 50_000, 1));
		expect(bytes).toBeGreaterThanOrEqual(50_000);
		expect(bytes).toBeLessThan(53_000);
	});

	it('gives each context one shared dependency and each feature its own chunk', () => {
		const world = buildWorld(shape);
		expect(world.libraries.size).toBe(2);
		expect(new Set(world.features.map((f) => f.chunk)).size).toBe(6);
		expect(world.features.every((f) => f.library === world.libraries.get(f.context))).toBe(true);
	});

	it('changes only the changed features, their bundles and the manifests on a partial deploy', () => {
		const before = buildWorld(shape);
		const after = buildWorld({ ...shape, changedFeatures: [4] });
		const changed = [...after.files.keys()].filter((path) => !before.files.has(path));
		expect(changed.some((path) => path.startsWith('/f/f4.'))).toBe(true);
		expect(changed.some((path) => path.startsWith('/app/eager-bundle.'))).toBe(true);
		expect(changed.some((path) => path.startsWith('/app/hybrid-bundle.'))).toBe(false);
		expect(changed.filter((path) => path.startsWith('/f/'))).toHaveLength(1);
		expect(changed.filter((path) => path.startsWith('/lib/'))).toHaveLength(0);
	});

	it('serves pages without third-party references', () => {
		const world = buildWorld(shape);
		for (const file of world.files.values()) expect(file.body).not.toMatch(/https?:\/\//);
	});
});
