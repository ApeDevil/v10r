import { describe, expect, it } from 'vitest';
import { PATTERNS } from '#lib/server/patterns/index.ts';
import { patternSeedType } from './pattern-seed-type.ts';
import { registeredSeedTypes } from './registered-seed-types.ts';

describe('patterns as tribe seeds', () => {
	it('describes every record of the pattern library, in the language of the reader', async () => {
		const ids = PATTERNS.map(({ id }) => id);
		const described = await patternSeedType.describe([...ids, 'no-such-pattern'], 'de');
		expect([...described.keys()]).toEqual(ids);
		expect(described.get('comments')).toEqual({
			title: 'Comments',
			href: '/de/docs/pattern-library/comments',
			authorId: null,
			authorAgeLevel: 0,
		});
	});

	it('is registered, and leaves age voting off because pattern pages are the same file for every reader', async () => {
		const seed = { type: 'pattern', id: 'comments' };
		await expect(registeredSeedTypes.admit(seed, 'rating', 'en')).resolves.toMatchObject({ title: 'Comments' });
		await expect(registeredSeedTypes.admit(seed, 'age', 'en')).rejects.toMatchObject({ refusal: 'action_not_enabled' });
	});
});
