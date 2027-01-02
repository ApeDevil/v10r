type DeviceLink = typeof import('./wasm/device_link.js');
type NameOf<E> = Extract<keyof E, string>;

export type RefusalName = NameOf<DeviceLink['Refusal']>;
export type CommandName = NameOf<DeviceLink['DoorCommand']>;
export type GarageProtection = NameOf<DeviceLink['Protection']>;

export const GARAGE_PROTECTIONS = [
	'Secrecy',
	'Authentication',
	'ReplayMemory',
	'Integrity',
	'Freshness',
	'LossTolerance',
	'PairingConsent',
	'FreshExchange',
] as const satisfies readonly GarageProtection[];

export type GarageStep<T> = { accepted: true; value: T } | { accepted: false; refusal: RefusalName };

export interface RadioMessage {
	index: number;
	kind: NameOf<DeviceLink['MessageKind']>;
	origin: NameOf<DeviceLink['Origin']>;
	sentAt: number;
	bytes: Uint8Array;
}

export interface GarageSnapshot {
	now: number;
	door: NameOf<DeviceLink['DoorPosition']>;
	remotes: number[];
	radio: RadioMessage[];
}

/**
 * One garage with its remotes, its radio and an attacker. Nothing happens by itself: a message
 * waits on the radio until `deliver`, and time stands still until `advance`.
 */
export class SimulatedGarage {
	readonly #link: DeviceLink;
	readonly #simulation: InstanceType<DeviceLink['GarageSimulation']>;

	constructor(link: DeviceLink, seed: Uint8Array, without: readonly GarageProtection[] = []) {
		this.#link = link;
		this.#simulation = new link.GarageSimulation(
			seed,
			without.map((name) => link.Protection[name]),
		);
	}

	snapshot(): GarageSnapshot {
		const simulation = this.#simulation;
		return {
			now: simulation.now,
			door: nameOf(this.#link.DoorPosition, simulation.door),
			remotes: [...simulation.remotes],
			radio: Array.from({ length: simulation.messageCount }, (_, index) => this.#radioMessage(index)),
		};
	}

	advance(milliseconds: number): void {
		this.#simulation.advance(milliseconds);
	}

	pressPairingButton(): void {
		this.#simulation.pressPairingButton();
	}

	pair(): GarageStep<number> {
		return this.#step(() => this.#simulation.pair());
	}

	remove(remote: number): boolean {
		return this.#simulation.remove(remote);
	}

	/** Returns the place of the remote's message on the radio. */
	press(remote: number, command: CommandName): GarageStep<number> {
		return this.#step(() => this.#simulation.transmit(remote, this.#link.DoorCommand[command]));
	}

	/** Returns the place of the answer on the radio, or `null` when nothing more follows. */
	deliver(index: number): GarageStep<number | null> {
		return this.#step(() => this.#simulation.deliver(index) ?? null);
	}

	deliverAll(index: number): GarageStep<null> {
		let next: number | null = index;
		while (next !== null) {
			const step: GarageStep<number | null> = this.deliver(next);
			if (!step.accepted) return step;
			next = step.value;
		}
		return { accepted: true, value: null };
	}

	swapOpenAndClose(index: number): GarageStep<number> {
		return this.#step(() => this.#simulation.swapOpenAndClose(index));
	}

	forge(remote: number, command: CommandName): GarageStep<void> {
		return this.#step(() => this.#simulation.forge(remote, this.#link.DoorCommand[command]));
	}

	pairSecretly(command: CommandName): GarageStep<void> {
		return this.#step(() => this.#simulation.pairSecretly(this.#link.DoorCommand[command]));
	}

	stealKeys(remote: number): GarageStep<void> {
		return this.#step(() => this.#simulation.stealKeys(remote));
	}

	/** What the attacker reads in a recorded message with every key stolen so far. */
	eavesdrop(index: number): CommandName | null {
		const command = this.#simulation.eavesdrop(index);
		return command === undefined ? null : nameOf(this.#link.DoorCommand, command);
	}

	close(): void {
		this.#simulation.free();
	}

	#radioMessage(index: number): RadioMessage {
		const simulation = this.#simulation;
		return {
			index,
			kind: nameOf(this.#link.MessageKind, simulation.messageKind(index)),
			origin: nameOf(this.#link.Origin, simulation.messageOrigin(index)),
			sentAt: simulation.messageSentAt(index) ?? 0,
			bytes: simulation.messageBytes(index) ?? new Uint8Array(),
		};
	}

	#step<T>(act: () => T): GarageStep<T> {
		try {
			return { accepted: true, value: act() };
		} catch (refusal) {
			if (typeof refusal !== 'number') throw refusal;
			return { accepted: false, refusal: nameOf(this.#link.Refusal, refusal) };
		}
	}
}

function nameOf<E extends object>(names: E, value: number | undefined): NameOf<E> {
	const name = value === undefined ? undefined : (names as Record<number, unknown>)[value];
	if (typeof name !== 'string') throw new RangeError(`device-link: no name for ${value}`);
	return name as NameOf<E>;
}
