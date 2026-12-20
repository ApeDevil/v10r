import {
	DEVICE_SIGN_IN_API,
	DEVICE_SIGN_IN_CODE_FRAGMENT_KEY,
	type DeviceSignInStage,
	SIGN_IN_CODE_ALPHABET,
	SIGN_IN_CODE_LENGTH,
} from './device-sign-in-wire.ts';

export type DeviceSignInAnswer<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

type Send = (input: string, init: RequestInit) => Promise<Response>;

export async function deviceSignInCall<T = null>(
	path: string,
	method: 'GET' | 'POST' | 'DELETE' = 'GET',
	body?: unknown,
	send: Send = (input, init) => fetch(input, init),
): Promise<DeviceSignInAnswer<T>> {
	try {
		const response = await send(`${DEVICE_SIGN_IN_API}${path}`, {
			method,
			credentials: 'same-origin',
			headers: {
				'x-requested-with': 'fetch',
				...(body === undefined ? {} : { 'content-type': 'application/json' }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		if (response.status === 204) return { ok: true, data: null as T };
		const payload = await response.json().catch(() => null);
		if (response.ok) return { ok: true, data: payload?.data as T };
		return { ok: false, status: response.status, code: payload?.error?.code ?? 'unknown' };
	} catch {
		return { ok: false, status: 0, code: 'network' };
	}
}

const HALF = SIGN_IN_CODE_LENGTH / 2;

export function typedSignInCode(input: string): string {
	const letters = [...input.toUpperCase()].filter((letter) => SIGN_IN_CODE_ALPHABET.includes(letter));
	const kept = letters.slice(0, SIGN_IN_CODE_LENGTH).join('');
	return kept.length > HALF ? `${kept.slice(0, HALF)}-${kept.slice(HALF)}` : kept;
}

export function isCompleteSignInCode(code: string): boolean {
	return code.replace('-', '').length === SIGN_IN_CODE_LENGTH;
}

export function signInCodeFromFragment(hash: string): string | null {
	const value = new URLSearchParams(hash.replace(/^#/, '')).get(DEVICE_SIGN_IN_CODE_FRAGMENT_KEY);
	if (!value) return null;
	const code = typedSignInCode(value);
	return isCompleteSignInCode(code) ? code : null;
}

export const FINAL_REQUESTER_STAGES: ReadonlySet<DeviceSignInStage> = new Set([
	'approved',
	'denied',
	'redeemed',
	'cancelled',
	'expired',
]);

export type RedemptionOutcome = 'signed-in' | 'retry' | 'start-over' | 'refused';

export function redemptionOutcome(answer: DeviceSignInAnswer<unknown>): RedemptionOutcome {
	if (answer.ok) return 'signed-in';
	if (answer.status === 403) return 'refused';
	if (answer.status === 410 || answer.status === 409 || answer.status === 404) return 'start-over';
	return 'retry';
}

export type SignInDecisionOutcome = 'approved' | 'denied' | 'verify-again' | 'daily-limit' | 'gone' | 'failed';

export function decisionOutcome(answer: DeviceSignInAnswer<{ stage: 'approved' | 'denied' }>): SignInDecisionOutcome {
	if (answer.ok) return answer.data.stage;
	if (answer.code === 'fresh_verification_required') return 'verify-again';
	if (answer.code === 'daily_limit') return 'daily-limit';
	if (answer.status === 404) return 'gone';
	return 'failed';
}

export function fillSignInCopy(template: string, values: Record<string, string>): string {
	return template.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);
}
