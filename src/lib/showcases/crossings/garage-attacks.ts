import type { CommandName, GarageProtection, GarageStep, SimulatedGarage } from '#lib/device-link/index.ts';
import { type AttackStep, type AttackVerdict, shownBytes } from './attack-report';

export const GARAGE_ATTACKS = {
	'open-later': ['FreshExchange'],
	'send-again': ['ReplayMemory'],
	'pose-as-remote': ['Authentication'],
} as const satisfies Record<string, readonly GarageProtection[]>;

export type GarageAttack = keyof typeof GARAGE_ATTACKS;

const LONGER_THAN_A_SESSION_MS = 10 * 60_000;

/** Pairs one remote and shuts the door with it. */
export function prepareGarage(garage: SimulatedGarage): number {
	garage.pressPairingButton();
	const remote = accepted(garage.pair());
	useRemote(garage, remote, 'Close');
	return remote;
}

/** Presses a button and lets every message arrive. Returns the place of the command on the radio. */
export function useRemote(garage: SimulatedGarage, remote: number, command: CommandName): number {
	const first = accepted(garage.press(remote, command));
	accepted(garage.deliverAll(first));
	const { radio } = garage.snapshot();
	return radio.findLastIndex(({ kind }) => kind === 'Payload');
}

/** Hands out one step at a time, so the door can be seen moving between them. */
export function* attackGarage(
	garage: SimulatedGarage,
	remote: number,
	attack: GarageAttack,
): Generator<AttackStep, AttackVerdict> {
	if (attack === 'pose-as-remote') {
		const forged = garage.forge(remote, 'Open');
		yield { by: 'attacker', event: 'posed' };
		return yield* doorAnswers(forged, 'poserRefused');
	}

	const recorded = useRemote(garage, remote, 'Open');
	const bytes = shownBytes(garage.snapshot().radio[recorded].bytes);
	yield { by: 'you', event: 'pressedOpen', bytes };
	useRemote(garage, remote, 'Close');
	yield { by: 'you', event: 'pressedClose' };

	if (attack === 'send-again') {
		const repeated = garage.deliver(recorded);
		yield { by: 'attacker', event: 'recordingPlayed', bytes };
		return yield* doorAnswers(repeated, 'repeatRefused');
	}

	garage.advance(LONGER_THAN_A_SESSION_MS);
	accepted(garage.stealKeys(remote));
	yield { by: 'attacker', event: 'remoteKeysStolen' };
	const read = garage.eavesdrop(recorded) === 'Open';
	yield read
		? { by: 'attacker', event: 'recordingRead' }
		: { by: 'target', event: 'recordingUnreadable', refused: true };
	return read ? 'worked' : 'failed';
}

function* doorAnswers(step: GarageStep<unknown>, refusal: string): Generator<AttackStep, AttackVerdict> {
	yield step.accepted ? { by: 'target', event: 'doorOpens' } : { by: 'target', event: refusal, refused: true };
	return step.accepted ? 'worked' : 'failed';
}

function accepted<T>(step: GarageStep<T>): T {
	if (!step.accepted) throw new Error(`The garage refused an ordinary step: ${step.refusal}`);
	return step.value;
}
