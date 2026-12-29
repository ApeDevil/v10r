import { expect, it } from 'vitest';
import { highestAdmittedAgeLevel, UNPROVEN_AGE_LEVEL } from './index.ts';

it('proves nobody to be an adult until a verification service is connected', async () => {
	expect(await highestAdmittedAgeLevel('someone')).toBe(UNPROVEN_AGE_LEVEL);
	expect(UNPROVEN_AGE_LEVEL).toBeLessThan(18);
});
