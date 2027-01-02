import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { GARAGE_PROTECTIONS, type GarageProtection, SimulatedGarage } from './simulated-garage';
import * as link from './wasm/device_link.js';

beforeAll(async () => {
	const bytes = await readFile(new URL('./wasm/device_link_bg.wasm', import.meta.url));
	await link.default({ module_or_path: await WebAssembly.compile(bytes) });
});

function accepted<T>(step: { accepted: true; value: T } | { accepted: false; refusal: string }): T {
	if (!step.accepted) throw new Error(`refused: ${step.refusal}`);
	return step.value;
}

function pairedGarage(without: GarageProtection[] = []) {
	const garage = new SimulatedGarage(link, new Uint8Array(32).fill(7), without);
	garage.pressPairingButton();
	const remote = accepted(garage.pair());
	accepted(garage.deliverAll(accepted(garage.press(remote, 'Close'))));
	return { garage, remote };
}

const FIVE_MINUTES = 5 * 60_000;
const ONE_SESSION = 10 * 60_000;

const attacks: Record<GarageProtection, (garage: SimulatedGarage, remote: number) => boolean> = {
	Secrecy: (garage, remote) => garage.eavesdrop(accepted(garage.press(remote, 'Open'))) === 'Open',
	Authentication: (garage, remote) => garage.forge(remote, 'Open').accepted,
	ReplayMemory: (garage, remote) => {
		const open = accepted(garage.press(remote, 'Open'));
		accepted(garage.deliverAll(open));
		accepted(garage.deliverAll(accepted(garage.press(remote, 'Close'))));
		return garage.deliver(open).accepted;
	},
	Integrity: (garage, remote) => {
		const changed = accepted(garage.swapOpenAndClose(accepted(garage.press(remote, 'Close'))));
		return garage.deliver(changed).accepted;
	},
	Freshness: (garage, remote) => {
		const open = accepted(garage.press(remote, 'Open'));
		garage.advance(FIVE_MINUTES);
		return garage.deliver(open).accepted;
	},
	LossTolerance: (garage, remote) => {
		accepted(garage.press(remote, 'Open'));
		garage.advance(3_000);
		return !garage.deliverAll(accepted(garage.press(remote, 'Open'))).accepted;
	},
	PairingConsent: (garage) => garage.pairSecretly('Open').accepted,
	FreshExchange: (garage, remote) => {
		const open = accepted(garage.press(remote, 'Open'));
		accepted(garage.deliverAll(open));
		garage.advance(ONE_SESSION);
		accepted(garage.stealKeys(remote));
		return garage.eavesdrop(open) === 'Open';
	},
};

const attacksThatOpenTheDoor: GarageProtection[] = [
	'Authentication',
	'ReplayMemory',
	'Integrity',
	'Freshness',
	'PairingConsent',
];

describe('the garage simulation in WebAssembly', () => {
	it('names every protection of the library', () => {
		const names = Object.keys(link.Protection).filter((name) => Number.isNaN(Number(name)));
		expect([...GARAGE_PROTECTIONS].sort()).toEqual(names.sort());
	});

	it.each(GARAGE_PROTECTIONS)('an attack succeeds without %s and fails with it', (protection) => {
		const open = pairedGarage([protection]);
		expect(attacks[protection](open.garage, open.remote)).toBe(true);
		const guarded = pairedGarage();
		expect(attacks[protection](guarded.garage, guarded.remote)).toBe(false);
		if (attacksThatOpenTheDoor.includes(protection)) {
			expect(open.garage.snapshot().door).toBe('Open');
			expect(guarded.garage.snapshot().door).toBe('Closed');
		}
		open.garage.close();
		guarded.garage.close();
	});

	it('shows each step of a first use', () => {
		const garage = new SimulatedGarage(link, new Uint8Array(32).fill(1));
		expect(garage.pair()).toEqual({ accepted: false, refusal: 'PairingClosed' });
		garage.pressPairingButton();
		const remote = accepted(garage.pair());
		let next: number | null = accepted(garage.press(remote, 'Open'));
		while (next !== null) next = accepted(garage.deliver(next));
		const { door, remotes, radio } = garage.snapshot();
		expect(door).toBe('Open');
		expect(remotes).toEqual([remote]);
		expect(radio.map(({ kind, origin }) => [kind, origin])).toEqual([
			['Hello', 'Portable'],
			['Welcome', 'Base'],
			['Payload', 'Portable'],
			['Receipt', 'Base'],
		]);
		expect(radio.map(({ bytes }) => bytes.length)).toEqual([1254, 1166, 50, 38]);
		garage.close();
	});

	it('removes one remote and keeps the other', () => {
		const { garage, remote } = pairedGarage();
		garage.pressPairingButton();
		const second = accepted(garage.pair());
		expect(garage.remove(remote)).toBe(true);
		const press = accepted(garage.press(remote, 'Open'));
		expect(garage.deliver(press)).toEqual({ accepted: false, refusal: 'NotPaired' });
		accepted(garage.deliverAll(accepted(garage.press(second, 'Open'))));
		expect(garage.snapshot()).toMatchObject({ door: 'Open', remotes: [second] });
		garage.close();
	});

	it('repeats the same run from the same seed', () => {
		const radio = () => pairedGarage().garage.snapshot().radio;
		expect(radio()).toEqual(radio());
	});
});
