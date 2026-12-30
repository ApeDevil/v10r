import { authClient } from '#lib/auth-client.ts';

export type PasskeyAddition =
	| { status: 'added' }
	| { status: 'cancelled' }
	| { status: 'refused'; code?: string; message?: string };

/** WebAuthn reports a dismissed window as NotAllowedError: that is a choice, not a failure. */
const isDismissal = (message: string | undefined) => !!message && /not.?allowed|abort/i.test(message);

export async function addPasskey(name?: string): Promise<PasskeyAddition> {
	try {
		const result = await authClient.passkey.addPasskey({ name });
		if (!result?.error) return { status: 'added' };
		const { code, message } = result.error as { code?: string; message?: string };
		return isDismissal(message) ? { status: 'cancelled' } : { status: 'refused', code, message };
	} catch (error) {
		return isDismissal(error instanceof Error ? error.message : undefined)
			? { status: 'cancelled' }
			: { status: 'refused' };
	}
}
