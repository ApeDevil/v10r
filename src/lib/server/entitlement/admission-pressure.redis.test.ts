import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import type { TokenAdmission } from '#lib/server/ai/index.ts';
import { type LocalRedis, type RequestFate, startLocalRedis } from '#lib/server/test/local-redis.fixture.ts';
import type { Caller } from './caller';

const INSTANCES = 4;
const HOLD_MS = 90_000;

let store: LocalRedis;
let instances: Awaited<ReturnType<typeof startInstance>>[];

/** A module graph of its own: its own Redis client, guard, local counts and limiters. */
async function startInstance() {
	vi.resetModules();
	const { reserveTokens, readSiteSpend, clearLocalSpend } = await import('#lib/server/ai/budget.ts');
	const { resumeRedis } = await import('#lib/server/cache/index.ts');
	const { defaultAllowanceLedger } = await import('#lib/server/http/allowance-ledger.ts');
	const { createSharedInFlightLimit } = await import('#lib/server/http/shared-in-flight-limit.ts');
	const { admitOperation } = await import('./admission');
	const { createPressureSensor } = await import('./resource-pressure');
	return {
		reserveTokens,
		readSiteSpend,
		clearLocalSpend,
		resumeRedis,
		defaultAllowanceLedger,
		createSharedInFlightLimit,
		admitOperation,
		createPressureSensor,
	};
}

beforeAll(async () => {
	store = await startLocalRedis();
	vi.stubEnv('UPSTASH_REDIS_REST_URL', store.origin);
	vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'local-token');
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await store?.close();
});

beforeEach(async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	await store.command('FLUSHALL');
	instances = [];
	for (let i = 0; i < INSTANCES; i++) instances.push(await startInstance());
	store.requests.length = 0;
});

afterEach(() => {
	store.recover();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const instanceFor = (i: number) => instances[i % INSTANCES];
const burst = <T>(size: number, run: (i: number) => Promise<T>) =>
	Promise.all(Array.from({ length: size }, (_, i) => run(i)));
const today = () => new Date().toISOString().slice(0, 10);
const spentBy = async (budgetId: string) => Number(await store.command('GET', `ai:budget:${budgetId}:${today()}`));
const spentBySite = async () => Number(await store.command('GET', `ai:budget-site:${today()}`));
const admittedTokens = (admissions: TokenAdmission[]) =>
	admissions.reduce((sum, admission) => sum + (admission.admitted ? admission.reservation.tokens : 0), 0);

function nextRequest(fate: RequestFate) {
	let decided = false;
	store.decide(() => {
		if (decided) return 'answer';
		decided = true;
		return fate;
	});
}

function resumeAll() {
	store.recover();
	for (const instance of instances) instance.resumeRedis();
}

describe('token budget at its cap', () => {
	it('fills one account to its cap and no further, whatever arrives at once', async () => {
		const admissions = await burst(200, (i) => instanceFor(i).reserveTokens('account', 1_000));
		expect(admittedTokens(admissions)).toBe(DAILY_TOKEN_CAP);
		expect(await spentBy('account')).toBe(DAILY_TOKEN_CAP);
		expect(await spentBySite()).toBe(DAILY_TOKEN_CAP);
		expect(Number(await store.command('TTL', `ai:budget:account:${today()}`))).toBeGreaterThan(24 * 3_600);
	});

	it('bounds many accounts together by the site cap', async () => {
		const admissions = await burst(300, (i) => instanceFor(i).reserveTokens(`account-${i}`, 5_000));
		expect(admittedTokens(admissions)).toBe(SITE_DAILY_TOKEN_CAP);
		expect(await spentBySite()).toBe(SITE_DAILY_TOKEN_CAP);
	});

	it('admits every call that fits beside a burst that does not, and leaves nothing of the refused', async () => {
		await instances[0].reserveTokens('account', DAILY_TOKEN_CAP * 0.8);
		store.requests.length = 0;
		const sizeOf = (i: number) => (i % 2 === 0 ? 100 : 30_000);
		const admissions = await burst(120, (i) => instanceFor(i).reserveTokens('account', sizeOf(i)));
		expect(admissions.filter((admission, i) => sizeOf(i) === 100 && admission.admitted)).toHaveLength(60);
		expect(admissions.filter((admission, i) => sizeOf(i) !== 100 && admission.admitted)).toHaveLength(0);
		expect(await spentBy('account')).toBe(DAILY_TOKEN_CAP * 0.8 + 6_000);
		expect(store.requests.flat()).toHaveLength(120);
	});

	it('runs few commands for each answer, since a script is billed for every call it makes', async () => {
		const callsOf = async (work: () => Promise<unknown>) => {
			await store.command('CONFIG', 'RESETSTAT');
			await work();
			const stats = String(await store.command('INFO', 'commandstats'));
			return [...stats.matchAll(/cmdstat_(?!config)[^:]+:calls=(\d+)/g)].reduce(
				(sum, [, calls]) => sum + Number(calls),
				0,
			);
		};
		const [instance] = instances;
		const first = await instance.reserveTokens('account', 10_000);
		if (!first.admitted) throw new Error('expected admitted');
		expect(await callsOf(() => instance.reserveTokens('account', 10_000))).toBe(4);
		expect(await callsOf(() => instance.reserveTokens('account', DAILY_TOKEN_CAP))).toBe(2);
		expect(await callsOf(() => first.reservation.settle(5_000))).toBe(4);
	});

	it('stays refused at the cap while Redis refuses every write but the first', async () => {
		await instances[0].reserveTokens('account', DAILY_TOKEN_CAP);
		let sent = 0;
		store.decide(() => (sent++ === 0 ? 'answer' : 'refuse'));
		expect((await instances[1].reserveTokens('account', 40_000)).admitted).toBe(false);
		expect(await spentBy('account')).toBe(DAILY_TOKEN_CAP);
	});

	it.each([
		['below', 4_000],
		['above', 16_000],
	])('settles once %s the estimate when the reply is lost and the client resends', async (_, actual) => {
		const admission = await instances[0].reserveTokens('account', 10_000);
		if (!admission.admitted) throw new Error('expected admitted');
		nextRequest('lose-reply');
		await admission.reservation.settle(actual);
		expect(await spentBy('account')).toBe(actual);
		expect(await spentBySite()).toBe(actual);
	});

	it('never counts less than was admitted when the reply to a reservation is lost', async () => {
		nextRequest('lose-reply');
		const admission = await instances[0].reserveTokens('account', 10_000);
		expect(admission.admitted).toBe(true);
		expect(await spentBy('account')).toBe(20_000);
	});

	it('spends at most the outage allowance per instance, then resumes on the combined total', async () => {
		store.decide(() => 'refuse');
		const optional = await burst(100, (i) => instanceFor(i).reserveTokens('showcase', 100, { optional: true }));
		expect(admittedTokens(optional)).toBe(0);
		const required = await burst(400, (i) => instanceFor(i).reserveTokens(`account-${i}`, 1_000));
		expect(admittedTokens(required)).toBe(INSTANCES * OUTAGE_INSTANCE_TOKEN_CAP);
		expect(await spentBySite()).toBe(0);

		resumeAll();
		for (const instance of instances) await instance.reserveTokens('after', 1);
		expect(await spentBySite()).toBe(INSTANCES * OUTAGE_INSTANCE_TOKEN_CAP + INSTANCES);
	});
});

describe('admitOperation at its request bounds', () => {
	const visitor = (address: string): Caller => ({ callerClass: 'public', accountId: null, addressKey: address });
	const run = (i: number, address: string) =>
		instanceFor(i).admitOperation('model-inference-showcase', visitor(address));

	beforeEach(() => {
		const HOUR = 3_600_000;
		vi.useFakeTimers({ toFake: ['Date'], now: Math.ceil(Date.now() / HOUR) * HOUR + 10_000 });
	});

	it('admits five per address and sixty for the class across instances, exactly', async () => {
		const oneAddress = await burst(100, (i) => run(i, 'ip:one'));
		expect(oneAddress.filter((admission) => admission.admitted)).toHaveLength(5);

		const manyAddresses = await burst(200, (i) => run(i, `ip:${i}`));
		expect(manyAddresses.filter((admission) => admission.admitted)).toHaveLength(55);
		for (const admission of manyAddresses) {
			if (!admission.admitted) expect(admission.retryAfterMs).toBeGreaterThan(0);
		}
	});

	it('counts per instance while Redis refuses, and across instances again after it', async () => {
		store.decide(() => 'refuse');
		const during = await burst(400, (i) => run(i, `ip:${i}`));
		expect(during.filter((admission) => admission.admitted)).toHaveLength(60 * INSTANCES);

		resumeAll();
		const after = await burst(200, (i) => run(i, `ip:after-${i}`));
		expect(after.filter((admission) => admission.admitted)).toHaveLength(60);
	});

	it('spends no tokens on what a silent Redis let through uncounted', async () => {
		vi.useRealTimers();
		store.decide(() => 'silent');
		const admissions = await burst(100, (i) => run(i, 'ip:one'));
		expect(admissions.filter((admission) => admission.admitted).length).toBeGreaterThan(5);
		const reservations = await burst(100, (i) => instanceFor(i).reserveTokens('anonymous', 1_000, { optional: true }));
		expect(admittedTokens(reservations)).toBe(0);
	});
});

describe('shared in-flight work at its capacity', () => {
	const limits = (capacity: number) =>
		instances.map((instance) =>
			instance.createSharedInFlightLimit({ key: 'in-flight:pressure', capacity, holdMs: HOLD_MS }),
		);
	const held = async () => Number(await store.command('ZCARD', 'in-flight:pressure'));

	it('holds twelve at once out of two hundred, and gives every slot back', async () => {
		const pool = limits(12);
		for (let round = 0; round < 3; round++) {
			const entries = await burst(200, (i) => pool[i % INSTANCES].tryEnter());
			expect(entries.filter((entry) => entry.admitted)).toHaveLength(12);
			expect(await held()).toBe(12);
			await Promise.all(entries.map((entry) => entry.admitted && entry.leave()));
			expect(await held()).toBe(0);
		}
	});

	it('admits the caller whose first reply was lost on the slot it already took', async () => {
		const [limit, other] = limits(1);
		nextRequest('lose-reply');
		const entry = await limit.tryEnter();
		expect(entry.admitted).toBe(true);
		expect(await held()).toBe(1);
		expect((await other.tryEnter()).admitted).toBe(false);
		if (entry.admitted) await entry.leave();
		expect((await other.tryEnter()).admitted).toBe(true);
	});

	it('admits nothing while Redis refuses, and works again after it', async () => {
		const pool = limits(12);
		store.decide(() => 'refuse');
		const during = await burst(100, (i) => pool[i % INSTANCES].tryEnter());
		expect(during.filter((entry) => entry.admitted)).toHaveLength(0);
		resumeAll();
		const after = await burst(100, (i) => pool[i % INSTANCES].tryEnter());
		expect(after.filter((entry) => entry.admitted)).toHaveLength(12);
	});
});

describe('shared allowance at its limit', () => {
	it('charges the account and the site together or not at all', async () => {
		const now = Date.now();
		const counters = (account: string) => [
			{ name: 'account', key: `pressure:${account}`, limit: 30, windowMs: 86_400_000 },
			{ name: 'site', key: 'pressure:site', limit: 100, windowMs: 86_400_000 },
		];
		const verdicts = await burst(400, (i) => {
			const ledger = instanceFor(i).defaultAllowanceLedger();
			if (!ledger) throw new Error('expected a shared ledger');
			return ledger.charge({ counters: counters(`account-${i % 5}`), weight: 1, now });
		});
		expect(verdicts.filter((verdict) => verdict.charged)).toHaveLength(100);
		const accounts = Array.from({ length: 5 }, (_, i) => counters(`account-${i}`)[0]);
		const used = await instances[0].defaultAllowanceLedger()?.used([...accounts, counters('any')[1]], now);
		expect(used?.at(-1)).toBe(100);
		expect(used?.slice(0, 5).reduce((sum, count) => sum + count, 0)).toBe(100);
		expect(Math.max(...(used?.slice(0, 5) ?? []))).toBeLessThanOrEqual(30);
	});
});

describe('site pressure under a burst', () => {
	it('reads the shared count once per instance, and again only after an outage hold', async () => {
		let now = 1_000_000;
		const sensors = instances.map((instance) =>
			instance.createPressureSensor({
				readSpend: instance.readSiteSpend,
				cap: SITE_DAILY_TOKEN_CAP,
				now: () => now,
				random: () => 1,
			}),
		);
		store.decide(() => 'refuse');
		const during = await burst(200, (i) => sensors[i % INSTANCES].read());
		expect(new Set(during.map((reading) => reading.pressure))).toEqual(new Set(['unknown']));
		expect(store.requests).toHaveLength(INSTANCES);

		resumeAll();
		now += 30_000;
		const after = await burst(200, (i) => sensors[i % INSTANCES].read());
		expect(new Set(after.map((reading) => reading.pressure))).toEqual(new Set(['normal']));
		expect(store.requests).toHaveLength(2 * INSTANCES);
	});
});
