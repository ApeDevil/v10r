import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GarageProtection } from '#lib/device-link/index.ts';
import { SimulatedGarage } from '#lib/device-link/simulated-garage.ts';
import * as link from '#lib/device-link/wasm/device_link.js';
import { attackGarage, GARAGE_ATTACKS, type GarageAttack, prepareGarage, useRemote } from './garage-attacks';

beforeAll(async () => {
	const bytes = await readFile('src/lib/device-link/wasm/device_link_bg.wasm');
	await link.default({ module_or_path: await WebAssembly.compile(bytes) });
});

function run(attack: GarageAttack, without: readonly GarageProtection[]) {
	const garage = new SimulatedGarage(link, new Uint8Array(32).fill(3), without);
	const steps = attackGarage(garage, prepareGarage(garage), attack);
	const events: string[] = [];
	let step = steps.next();
	while (!step.done) {
		events.push(step.value.event);
		step = steps.next();
	}
	const { door } = garage.snapshot();
	garage.close();
	return { events, verdict: step.value, door };
}

const attacks = Object.keys(GARAGE_ATTACKS) as GarageAttack[];

describe('attacks on the garage door', () => {
	it.each(attacks)('%s works without its protection', (attack) => {
		const { verdict, door } = run(attack, GARAGE_ATTACKS[attack]);
		expect(verdict).toBe('worked');
		expect(door).toBe(attack === 'open-later' ? 'Closed' : 'Open');
	});

	it.each(attacks)('%s fails with every protection on', (attack) => {
		expect(run(attack, [])).toMatchObject({ verdict: 'failed', door: 'Closed' });
	});

	it('opens and shuts for its own remote', () => {
		const garage = new SimulatedGarage(link, new Uint8Array(32).fill(4));
		const remote = prepareGarage(garage);
		expect(garage.snapshot().door).toBe('Closed');
		useRemote(garage, remote, 'Open');
		expect(garage.snapshot().door).toBe('Open');
		garage.close();
	});
});
