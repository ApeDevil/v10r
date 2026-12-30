import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { registeredSeedTypes } from '#lib/server/tribe/registered-seed-types.ts';

const CHECKOUT = join(import.meta.dirname, '../..');
const filesOf = (folder: string) =>
	readdirSync(join(CHECKOUT, folder), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name));

describe('the test seed outside the local world', () => {
	it('is refused by the seed types a deployment has', async () => {
		await expect(registeredSeedTypes.admit({ type: 'test', id: 'campfire' }, 'age', 'en')).rejects.toMatchObject({
			refusal: 'unknown_seed_type',
		});
	});

	it('has no file, no page and no mention in the source of the site', () => {
		const added = readdirSync(join(import.meta.dirname, 'overlay/src'), { recursive: true, encoding: 'utf8' });
		expect(added.length).toBeGreaterThan(0);
		const source = filesOf('src').filter((file) => /\.(ts|svelte|js)$/.test(file));
		expect(source.length).toBeGreaterThan(1000);
		expect(
			source.filter(
				(file) => /test-seed|local-world/.test(file) || /test-seed|local-world/.test(readFileSync(file, 'utf8')),
			),
		).toEqual([]);
	});
});
