import { authClient } from '#lib/auth-client.ts';

export type PasskeyRefusal = 'already-here' | 'too-many' | 'failed';

export type PasskeyAddition =
	| { status: 'added' }
	| { status: 'cancelled' }
	| { status: 'refused'; code?: string; reason: PasskeyRefusal };

/** WebAuthn reports a dismissed window as NotAllowedError: that is a choice, not a failure. */
const isDismissal = (message: string | undefined) => !!message && /not.?allowed|abort/i.test(message);

function refusalReason({ code, status }: { code?: string; status?: number }): PasskeyRefusal {
	if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'already-here';
	return status === 429 ? 'too-many' : 'failed';
}

export async function addPasskey(name?: string): Promise<PasskeyAddition> {
	try {
		const result = await authClient.passkey.addPasskey({ name });
		if (!result?.error) return { status: 'added' };
		const error = result.error as { code?: string; message?: string; status?: number };
		return isDismissal(error.message)
			? { status: 'cancelled' }
			: { status: 'refused', code: error.code, reason: refusalReason(error) };
	} catch (error) {
		return isDismissal(error instanceof Error ? error.message : undefined)
			? { status: 'cancelled' }
			: { status: 'refused', reason: 'failed' };
	}
}
