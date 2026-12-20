import { SIGN_IN_CODE_ALPHABET, SIGN_IN_CODE_LENGTH } from '#lib/device-sign-in/device-sign-in-wire.ts';
export const SIGN_IN_CODE_LIFETIME_MS = 5 * 60 * 1000;
export const SIGN_IN_CODE_ATTEMPTS = 5;

export type SignInCodeOrigin = 'own-device' | 'someone-else';

export type SignInCodeStage = 'idle' | 'shown' | 'matched' | 'approved' | 'refused' | 'expired' | 'locked';

export interface SignInCodeSimulation {
	stage: SignInCodeStage;
	origin: SignInCodeOrigin;
	code: string;
	clock: number;
	expiresAt: number;
	attemptsLeft: number;
	wrongEntry: boolean;
}

const OPEN_STAGES: ReadonlySet<SignInCodeStage> = new Set(['shown', 'matched']);

export function drawSignInCode(randomIndex: (size: number) => number): string {
	let code = '';
	for (let i = 0; i < SIGN_IN_CODE_LENGTH; i++)
		code += SIGN_IN_CODE_ALPHABET[randomIndex(SIGN_IN_CODE_ALPHABET.length)];
	return code;
}

export function formatSignInCode(code: string): string {
	const half = SIGN_IN_CODE_LENGTH / 2;
	return code.length > half ? `${code.slice(0, half)}-${code.slice(half)}` : code;
}

export function normalizeSignInCode(input: string): string {
	return input.toUpperCase().replace(/[^A-Z]/g, '');
}

export function idleSignInCode(): SignInCodeSimulation {
	return {
		stage: 'idle',
		origin: 'own-device',
		code: '',
		clock: 0,
		expiresAt: 0,
		attemptsLeft: SIGN_IN_CODE_ATTEMPTS,
		wrongEntry: false,
	};
}

export function requestSignInCode(
	simulation: SignInCodeSimulation,
	origin: SignInCodeOrigin,
	code: string,
): SignInCodeSimulation {
	return {
		stage: 'shown',
		origin,
		code,
		clock: simulation.clock,
		expiresAt: simulation.clock + SIGN_IN_CODE_LIFETIME_MS,
		attemptsLeft: SIGN_IN_CODE_ATTEMPTS,
		wrongEntry: false,
	};
}

export function enterSignInCode(simulation: SignInCodeSimulation, input: string): SignInCodeSimulation {
	if (simulation.stage !== 'shown') return simulation;
	if (normalizeSignInCode(input) === simulation.code) return { ...simulation, stage: 'matched', wrongEntry: false };
	const attemptsLeft = simulation.attemptsLeft - 1;
	return { ...simulation, attemptsLeft, wrongEntry: true, stage: attemptsLeft > 0 ? 'shown' : 'locked' };
}

export function approveSignInCode(simulation: SignInCodeSimulation): SignInCodeSimulation {
	return simulation.stage === 'matched' ? { ...simulation, stage: 'approved' } : simulation;
}

export function refuseSignInCode(simulation: SignInCodeSimulation): SignInCodeSimulation {
	return OPEN_STAGES.has(simulation.stage) ? { ...simulation, stage: 'refused', wrongEntry: false } : simulation;
}

export function letSignInTimePass(simulation: SignInCodeSimulation, milliseconds: number): SignInCodeSimulation {
	const clock = simulation.clock + milliseconds;
	const expired = OPEN_STAGES.has(simulation.stage) && clock >= simulation.expiresAt;
	return { ...simulation, clock, stage: expired ? 'expired' : simulation.stage, wrongEntry: false };
}

export function signInMinutesLeft(simulation: SignInCodeSimulation): number {
	return Math.max(0, Math.ceil((simulation.expiresAt - simulation.clock) / 60_000));
}
