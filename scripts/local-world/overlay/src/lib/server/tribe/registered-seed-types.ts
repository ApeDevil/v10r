import { registeredSeedTypes as appSeedTypes } from './app-seed-types.ts';
import { createSeedTypes, type SeedTypes } from './seed-types.ts';
import { testSeedType } from './test-seed-type.ts';

const testSeedTypes = createSeedTypes([testSeedType]);

export const registeredSeedTypes: SeedTypes = {
	get: (type) => testSeedTypes.get(type) ?? appSeedTypes.get(type),
	admit: (seed, action, locale) =>
		(testSeedTypes.get(seed.type) ? testSeedTypes : appSeedTypes).admit(seed, action, locale),
};
