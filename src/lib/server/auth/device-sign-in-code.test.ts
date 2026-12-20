import { describe, expect, it } from 'vitest';
import { SIGN_IN_CODE_ALPHABET, SIGN_IN_CODE_LENGTH } from '#lib/device-sign-in/device-sign-in-wire.ts';
import {
	displaySignInCode,
	isBrowserSecretShaped,
	newBrowserSecret,
	newSignInCode,
	readEnteredSignInCode,
} from './device-sign-in-code';

describe('sign-in code', () => {
	it('draws from consonants only, so codes spell no words and avoid 0/O and 1/I', () => {
		expect(SIGN_IN_CODE_ALPHABET).not.toMatch(/[AEIOUY0-9]/);
		for (let i = 0; i < 200; i++) {
			const code = newSignInCode();
			expect(code).toHaveLength(SIGN_IN_CODE_LENGTH);
			for (const letter of code) expect(SIGN_IN_CODE_ALPHABET).toContain(letter);
		}
	});

	it('carries about 34 bits, far beyond what the per-account entry limit can search', () => {
		expect(Math.log2(SIGN_IN_CODE_ALPHABET.length ** SIGN_IN_CODE_LENGTH)).toBeGreaterThan(34);
	});

	it('reads what a person types back to the stored form', () => {
		expect(displaySignInCode('BCDFGHJK')).toBe('BCDF-GHJK');
		expect(readEnteredSignInCode('bcdf-ghjk')).toBe('BCDFGHJK');
		expect(readEnteredSignInCode(' BCDF GHJK ')).toBe('BCDFGHJK');
		expect(readEnteredSignInCode('BCDFGHJK')).toBe('BCDFGHJK');
		expect(readEnteredSignInCode('BCDF-GHJA')).toBeNull();
		expect(readEnteredSignInCode('BCDF-GHJ')).toBeNull();
		expect(readEnteredSignInCode(12345678)).toBeNull();
		expect(readEnteredSignInCode('B'.repeat(100))).toBeNull();
	});

	it('browser secrets are 256-bit and recognised only in their own shape', () => {
		const secret = newBrowserSecret();
		expect(isBrowserSecretShaped(secret)).toBe(true);
		expect(isBrowserSecretShaped(`${secret}x`)).toBe(false);
		expect(isBrowserSecretShaped(undefined)).toBe(false);
	});
});
