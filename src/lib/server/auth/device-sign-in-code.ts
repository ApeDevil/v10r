import { createHash, randomBytes, randomInt } from 'node:crypto';
import { SIGN_IN_CODE_ALPHABET, SIGN_IN_CODE_LENGTH } from '#lib/device-sign-in/device-sign-in-wire.ts';

const BROWSER_SECRET_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const ENTERED_CODE_NOISE = /[\s-]/g;

export function newSignInCode(): string {
	let code = '';
	for (let i = 0; i < SIGN_IN_CODE_LENGTH; i++)
		code += SIGN_IN_CODE_ALPHABET[randomInt(0, SIGN_IN_CODE_ALPHABET.length)];
	return code;
}

export function displaySignInCode(code: string): string {
	const half = SIGN_IN_CODE_LENGTH / 2;
	return `${code.slice(0, half)}-${code.slice(half)}`;
}

export function readEnteredSignInCode(entered: unknown): string | null {
	if (typeof entered !== 'string' || entered.length > SIGN_IN_CODE_LENGTH * 3) return null;
	const code = entered.replace(ENTERED_CODE_NOISE, '').toUpperCase();
	if (code.length !== SIGN_IN_CODE_LENGTH) return null;
	for (const letter of code) if (!SIGN_IN_CODE_ALPHABET.includes(letter)) return null;
	return code;
}

export function newBrowserSecret(): string {
	return randomBytes(32).toString('base64url');
}

export function isBrowserSecretShaped(value: unknown): value is string {
	return typeof value === 'string' && BROWSER_SECRET_SHAPE.test(value);
}

export function signInDigest(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

export function newDeviceSignInId(): string {
	return `dsi_${randomBytes(12).toString('hex')}`;
}
