import { afterEach, describe, expect, it, vi } from 'vitest';
import { addPasskey } from './add-passkey.ts';

const register = vi.hoisted(() => vi.fn());
vi.mock('#lib/auth-client.ts', () => ({ authClient: { passkey: { addPasskey: register } } }));

afterEach(() => register.mockReset());

const refusedWith = (error: object) => register.mockResolvedValue({ data: null, error });

describe('a refused passkey', () => {
	it('is told apart by its kind and never carries the English text of the library', async () => {
		refusedWith({
			code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED',
			message: 'Previously registered',
			status: 400,
		});
		expect(await addPasskey()).toEqual({
			status: 'refused',
			code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED',
			reason: 'already-here',
		});

		refusedWith({ message: 'Too many requests. Please try again later.', status: 429 });
		expect(await addPasskey()).toEqual({ status: 'refused', code: undefined, reason: 'too-many' });

		register.mockRejectedValue(new Error('Failed to fetch'));
		expect(await addPasskey()).toEqual({ status: 'refused', reason: 'failed' });
	});

	it('keeps the code that asks for a fresh sign-in', async () => {
		refusedWith({ code: 'FRESH_SIGN_IN_REQUIRED', message: 'Sign in again', status: 403 });
		expect(await addPasskey()).toMatchObject({ status: 'refused', code: 'FRESH_SIGN_IN_REQUIRED' });
	});

	it('is no refusal when the person closed the window', async () => {
		refusedWith({ code: 'ERROR_CEREMONY_ABORTED', message: 'Registration was aborted', status: 400 });
		expect(await addPasskey()).toEqual({ status: 'cancelled' });
	});
});
