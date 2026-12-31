import { setTimeout } from 'node:timers/promises';
import { inspect, isDeepStrictEqual } from 'node:util';
import { createResident, type Resident } from '../../scripts/local-world/residents.ts';
import type { WorldDatabase } from '../../scripts/local-world/world-database.ts';
import type { SiteMode } from '../../scripts/local-world/world-environment.ts';
import type { SeededOrder } from './seeded-order.ts';
import { type Answer, type Asked, askSite, type Method } from './site-request.ts';

const LONGEST_HESITATION_MS = 40;
const AFTERMATH_DEADLINE_MS = 10_000;
const AFTERMATH_POLL_MS = 50;
const SHOWN = { depth: 6, breakLength: 160, maxArrayLength: 12 };

interface World {
	database: WorldDatabase;
	mode: SiteMode;
}

/** The people of one gathering, what they ask the site, and what turned out not to hold. */
export class Crowd {
	readonly database: WorldDatabase;
	readonly failures: string[] = [];
	requests = 0;
	readonly #mode: SiteMode;
	readonly #names = new Map<string, string>();

	constructor(
		world: World,
		/** Unused by any earlier run, so a gathering never meets what another one left behind. */
		readonly ground: string,
		readonly order: SeededOrder,
	) {
		this.database = world.database;
		this.#mode = world.mode;
	}

	async residents(count: number, accountDays = 0): Promise<Resident[]> {
		const before = this.#names.size;
		const residents = await Promise.all(
			Array.from({ length: count }, (_, index) =>
				createResident(this.database, { name: `Resident ${before + index + 1}`, accountDays }, this.#mode),
			),
		);
		for (const { id, name } of residents) this.#names.set(id, name);
		return residents;
	}

	/** A failure names people the same way in every run with one seed; their ids differ. */
	nameOf(id: string): string {
		return this.#names.get(id) ?? id;
	}

	async resident(accountDays = 0): Promise<Resident> {
		const [resident] = await this.residents(1, accountDays);
		return resident;
	}

	administrator(): Promise<Resident> {
		return createResident(this.database, { name: 'Administrator', accountDays: 0, isAdmin: true }, this.#mode);
	}

	/** For a request whose own answer does not matter, only what it does to the others. */
	askUnjudged(asked: Asked): Promise<Answer> {
		this.requests++;
		return askSite(asked);
	}

	async ask(resident: Resident | undefined, method: Method, path: string, body?: unknown): Promise<Answer> {
		const answer = await this.askUnjudged({ resident, method, path, body });
		if (answer.status >= 500) this.failures.push(`${method} ${path} answered ${answer.status} (${answer.refusal})`);
		return answer;
	}

	/** Starts all acts within a moment, in the order of the seed. The results come in the order given. */
	async atOnce<Result>(acts: readonly (() => Promise<Result>)[]): Promise<Result[]> {
		const started = new Map<() => Promise<Result>, Promise<Result>>();
		for (const act of this.order.shuffled(acts)) {
			const hesitation = this.order.below(LONGEST_HESITATION_MS);
			started.set(act, setTimeout(hesitation).then(act));
		}
		return Promise.all(acts.map((act) => started.get(act) as Promise<Result>));
	}

	expect(what: string, found: unknown, expected: unknown): void {
		if (isDeepStrictEqual(found, expected)) return;
		this.failures.push(`${what}: expected ${inspect(expected, SHOWN)}, found ${inspect(found, SHOWN)}`);
	}

	/** Waits for work the site does after its answer, and gives back the last reading when it never comes. */
	async aftermath<Reading>(read: () => Promise<Reading>, hasCome: (reading: Reading) => boolean): Promise<Reading> {
		const deadline = performance.now() + AFTERMATH_DEADLINE_MS;
		let reading = await read();
		while (!hasCome(reading) && performance.now() < deadline) {
			await setTimeout(AFTERMATH_POLL_MS);
			reading = await read();
		}
		return reading;
	}
}

/** How many answers there were of each kind, such as `{ '204': 1, 'already_appealed': 3 }`. */
export function tally(answers: readonly Answer[]): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const { status, refusal } of answers) {
		const kind = refusal ?? String(status);
		counts[kind] = (counts[kind] ?? 0) + 1;
	}
	return counts;
}
