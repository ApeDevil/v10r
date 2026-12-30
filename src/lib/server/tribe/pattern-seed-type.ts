import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { PATTERN_SEED_ACTIONS, PATTERN_SEED_TYPE } from '#lib/tribe/pattern-seed.ts';
import type { SeedDescription, SeedType } from './seed-types.ts';

export const patternSeedType: SeedType = {
	type: PATTERN_SEED_TYPE,
	actions: PATTERN_SEED_ACTIONS,
	async describe(seedIds, locale) {
		const { PATTERN_BY_ID } = await import('#lib/server/patterns/index.ts');
		return new Map(
			seedIds.flatMap((id): [string, SeedDescription][] => {
				const record = PATTERN_BY_ID.get(id);
				if (!record) return [];
				const href = localizeHref(`/docs/pattern-library/${id}`, { locale: locale as Locale });
				return [[id, { title: record.title, href, authorId: null, authorAgeLevel: 0 }]];
			}),
		);
	},
};
