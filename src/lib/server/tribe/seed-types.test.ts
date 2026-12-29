import { describe, expect, it, vi } from 'vitest';
import { createSeedTypes, type SeedDescription, type SeedType } from './seed-types.ts';

const COMMENTS: SeedDescription = { title: 'Comments', href: '/patterns/comments', authorId: null, authorAgeLevel: 0 };

function patternSeeds(): SeedType {
	return {
		type: 'pattern',
		actions: ['discussion', 'rating'],
		describe: vi.fn(async (seedIds) => new Map(seedIds.includes('comments') ? [['comments', COMMENTS]] : [])),
	};
}

describe('the seed types an app allows', () => {
	it('admits a seed that exists, for an action its type has switched on', async () => {
		const seedTypes = createSeedTypes([patternSeeds()]);
		await expect(seedTypes.admit({ type: 'pattern', id: 'comments' }, 'rating', 'en')).resolves.toEqual(COMMENTS);
	});

	it.each([
		[{ type: 'recipe', id: 'comments' }, 'rating', 'unknown_seed_type', 400],
		[{ type: 'pattern', id: 'comments' }, 'follow', 'action_not_enabled', 403],
		[{ type: 'pattern', id: 'missing' }, 'rating', 'seed_not_found', 404],
	] as const)('refuses %o for %s as %s', async (seed, action, refusal, status) => {
		const failure = await createSeedTypes([patternSeeds()])
			.admit(seed, action, 'en')
			.catch((error) => error);
		expect([failure.refusal, failure.toStatus()]).toEqual([refusal, status]);
	});

	it('looks nothing up for a type or an action it does not allow', async () => {
		const patterns = patternSeeds();
		const seedTypes = createSeedTypes([patterns]);
		await seedTypes.admit({ type: 'recipe', id: 'comments' }, 'rating', 'en').catch(() => {});
		await seedTypes.admit({ type: 'pattern', id: 'comments' }, 'follow', 'en').catch(() => {});
		expect(patterns.describe).not.toHaveBeenCalled();
	});

	it('does not start with one type registered twice', () => {
		expect(() => createSeedTypes([patternSeeds(), patternSeeds()])).toThrow('registered twice');
	});
});
