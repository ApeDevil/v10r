import { expect, it, vi } from 'vitest';

const TEST_SECRETS = ['ALTCHA_HMAC_KEY', 'BETTER_AUTH_SECRET', 'ENCRYPTION_KEY'];

it('no test sees a value from the .env or shell of the machine it runs on', async () => {
	const original = await vi.importActual<Record<string, unknown>>('$app/env/private');
	const held = Object.keys(original).filter((name) => original[name] !== undefined);
	expect(held.sort()).toEqual(TEST_SECRETS);
});
