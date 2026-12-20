import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SIGN_IN_CODE_ALPHABET, SIGN_IN_CODE_LENGTH } from '#lib/device-sign-in/device-sign-in-wire.ts';
import {
	approveSignInCode,
	drawSignInCode,
	enterSignInCode,
	formatSignInCode,
	idleSignInCode,
	letSignInTimePass,
	normalizeSignInCode,
	refuseSignInCode,
	requestSignInCode,
	SIGN_IN_CODE_ATTEMPTS,
	SIGN_IN_CODE_LIFETIME_MS,
	signInMinutesLeft,
} from './sign-in-code-simulation.ts';

const CODE = 'WDJBMJHT';
const shown = (origin: 'own-device' | 'someone-else' = 'own-device') =>
	requestSignInCode(idleSignInCode(), origin, CODE);

describe('sign-in code simulation', () => {
	it('draws codes of eight consonants, shown in two halves and read back however they are typed', () => {
		let next = 0;
		const code = drawSignInCode((size) => next++ % size);
		expect(code).toHaveLength(SIGN_IN_CODE_LENGTH);
		expect([...code].every((letter) => SIGN_IN_CODE_ALPHABET.includes(letter))).toBe(true);
		expect(SIGN_IN_CODE_ALPHABET).not.toMatch(/[AEIOUY]/);
		expect(formatSignInCode(CODE)).toBe('WDJB-MJHT');
		expect(normalizeSignInCode(' wdjb-mjht ')).toBe(CODE);
	});

	it('approves only after the shown code was entered on the signed-in device', () => {
		expect(approveSignInCode(shown()).stage).toBe('shown');
		const matched = enterSignInCode(shown(), 'wdjb mjht');
		expect(matched.stage).toBe('matched');
		expect(approveSignInCode(matched).stage).toBe('approved');
	});

	it('refuses an open request, and a refused or approved request stays closed', () => {
		const refused = refuseSignInCode(enterSignInCode(shown('someone-else'), CODE));
		expect(refused.stage).toBe('refused');
		expect(refused.origin).toBe('someone-else');
		expect(approveSignInCode(refused).stage).toBe('refused');
		expect(enterSignInCode(refused, CODE).stage).toBe('refused');
		const approved = approveSignInCode(enterSignInCode(shown(), CODE));
		expect(refuseSignInCode(approved).stage).toBe('approved');
	});

	it('counts wrong entries down and locks the code after the last attempt', () => {
		let simulation = shown();
		for (let left = SIGN_IN_CODE_ATTEMPTS - 1; left > 0; left--) {
			simulation = enterSignInCode(simulation, 'BBBBBBBB');
			expect(simulation).toMatchObject({ stage: 'shown', attemptsLeft: left, wrongEntry: true });
		}
		simulation = enterSignInCode(simulation, 'BBBBBBBB');
		expect(simulation.stage).toBe('locked');
		expect(enterSignInCode(simulation, CODE).stage).toBe('locked');
	});

	it('expires a shown or matched code once its lifetime has passed, and approval no longer works', () => {
		const matched = enterSignInCode(shown(), CODE);
		expect(signInMinutesLeft(matched)).toBe(5);
		const nearly = letSignInTimePass(matched, SIGN_IN_CODE_LIFETIME_MS - 1);
		expect(nearly.stage).toBe('matched');
		expect(signInMinutesLeft(nearly)).toBe(1);
		const expired = letSignInTimePass(nearly, 1);
		expect(expired.stage).toBe('expired');
		expect(signInMinutesLeft(expired)).toBe(0);
		expect(approveSignInCode(expired).stage).toBe('expired');
		expect(letSignInTimePass(shown(), SIGN_IN_CODE_LIFETIME_MS).stage).toBe('expired');
	});

	it('keeps an approved sign-in when time passes and starts a fresh lifetime for the next code', () => {
		const approved = approveSignInCode(enterSignInCode(shown(), CODE));
		const later = letSignInTimePass(approved, SIGN_IN_CODE_LIFETIME_MS * 2);
		expect(later.stage).toBe('approved');
		const again = requestSignInCode(later, 'own-device', 'BCDFGHJK');
		expect(again).toMatchObject({ stage: 'shown', attemptsLeft: SIGN_IN_CODE_ATTEMPTS });
		expect(signInMinutesLeft(again)).toBe(5);
	});

	it('runs entirely in the page: the simulation and its card reach no network and no account', () => {
		const sources = [
			new URL('./sign-in-code-simulation.ts', import.meta.url),
			new URL(
				'../../../routes/[[locale=locale]]/(public)/showcases/cross-device/_components/SignInCodeSimulation.svelte',
				import.meta.url,
			),
		].map((url) => readFileSync(url, 'utf8'));
		for (const source of sources) {
			expect(source).not.toMatch(/fetch\(|crossDeviceCall|XMLHttpRequest|WebSocket|EventSource|\/api\//);
			expect(source).not.toMatch(/#lib\/server|localStorage|sessionStorage|document\.cookie|setInterval/);
		}
	});
});
