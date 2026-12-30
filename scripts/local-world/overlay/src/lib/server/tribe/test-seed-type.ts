import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { TRIBE_ACTIONS } from '#lib/tribe/action.ts';
import type { SeedDescription, SeedType } from './seed-types.ts';

const SEED_ID = /^[a-z0-9-]+$/;

/** Every id is a seed of its own, so each run can take one that nobody has touched. */
export const testSeedType: SeedType = {
	type: 'test',
	actions: TRIBE_ACTIONS,
	async describe(seedIds, locale) {
		return new Map(
			seedIds
				.filter((id) => SEED_ID.test(id))
				.map((id): [string, SeedDescription] => [
					id,
					{
						title: `Test seed ${id}`,
						href: localizeHref(`/test-seed/${id}`, { locale: locale as Locale }),
						authorId: null,
						authorAgeLevel: 0,
					},
				]),
		);
	},
};
