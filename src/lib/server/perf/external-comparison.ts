import raw from './external-comparison.json';

export type GuardedWork<T> = (signal?: AbortSignal) => Promise<T>;
export type Guard = <T>(work: GuardedWork<T>, signal?: AbortSignal) => Promise<T>;
export type GuardRefusal = 'pool-full' | 'circuit-open' | 'timed-out';

export interface PoolLimits {
	concurrent: number;
	queued: number;
}

export interface CircuitLimits {
	consecutiveFailures: number;
	openForMs: number;
}

export interface RetryLimits {
	budgetMs: number;
	totalAttempts: number;
	attemptMaxMs: number;
	baseDelayMs: number;
	maxDelayMs: number;
}

export interface ResilienceArm {
	pool(limits: PoolLimits): Guard;
	circuit(limits: CircuitLimits): Guard;
	timeLimit(ms: number): Guard;
	retryWithinBudget(limits: RetryLimits): Guard;
	refusalOf(error: unknown): GuardRefusal | null;
}

export interface ObservedBehaviour {
	originCalls: number;
	outcome: string;
}

export interface SharedContract {
	id: string;
	workload: string;
	required: ObservedBehaviour;
	observe(arm: ResilienceArm): Promise<ObservedBehaviour>;
}

export interface KnownDifference {
	id: string;
	workload: string;
	observe(arm: ResilienceArm): Promise<ObservedBehaviour>;
}

export const unprotectedArm: ResilienceArm = {
	pool: () => (work) => work(),
	circuit: () => (work) => work(),
	timeLimit: () => (work) => work(),
	retryWithinBudget: () => (work) => work(),
	refusalOf: () => null,
};

const DEPENDENCY_DOWN = 'dependency down';
const OPEN_FOR_MS = 60;
const AFTER_REOPENING_MS = 120;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function heldDependency() {
	let release: () => void = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	return { release: () => release(), released };
}

async function settleOutcome(arm: ResilienceArm, call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'answered';
	} catch (error) {
		return arm.refusalOf(error) ?? (error instanceof Error ? error.message : 'unknown failure');
	}
}

async function openCircuit(arm: ResilienceArm) {
	const guard = arm.circuit({ consecutiveFailures: 3, openForMs: OPEN_FOR_MS });
	let originCalls = 0;
	const callHealthy = () =>
		settleOutcome(
			arm,
			guard(async () => {
				originCalls++;
			}),
		);
	const callFailing = () =>
		settleOutcome(
			arm,
			guard(async () => {
				originCalls++;
				throw new Error(DEPENDENCY_DOWN);
			}),
		);
	for (let i = 0; i < 3; i++) await callFailing();
	return { callHealthy, callFailing, originCalls: () => originCalls };
}

export const SHARED_CONTRACTS: readonly SharedContract[] = [
	{
		id: 'pool-overflow',
		workload: '20 simultaneous callers, 4 may run, 4 may wait',
		required: { originCalls: 8, outcome: 'answered 8, pool-full 12, peak 4' },
		async observe(arm) {
			const guard = arm.pool({ concurrent: 4, queued: 4 });
			let originCalls = 0;
			let running = 0;
			let peak = 0;
			const outcomes = await Promise.all(
				Array.from({ length: 20 }, () =>
					settleOutcome(
						arm,
						guard(async () => {
							originCalls++;
							running++;
							peak = Math.max(peak, running);
							await pause(10);
							running--;
						}),
					),
				),
			);
			const count = (outcome: string) => outcomes.filter((seen) => seen === outcome).length;
			return {
				originCalls,
				outcome: `answered ${count('answered')}, pool-full ${count('pool-full')}, peak ${peak}`,
			};
		},
	},
	{
		id: 'pool-slot-after-failure',
		workload: 'the only slot fails its work, then two callers arrive together',
		required: { originCalls: 2, outcome: `${DEPENDENCY_DOWN}, answered, pool-full` },
		async observe(arm) {
			const guard = arm.pool({ concurrent: 1, queued: 0 });
			let originCalls = 0;
			const failed = await settleOutcome(
				arm,
				guard(async () => {
					originCalls++;
					throw new Error(DEPENDENCY_DOWN);
				}),
			);
			const callHealthy = () =>
				settleOutcome(
					arm,
					guard(async () => {
						originCalls++;
						await pause(5);
					}),
				);
			const together = await Promise.all([callHealthy(), callHealthy()]);
			return { originCalls, outcome: [failed, ...together].join(', ') };
		},
	},
	{
		id: 'circuit-opens',
		workload: '12 callers in sequence against a failing dependency, threshold 3',
		required: { originCalls: 3, outcome: `${DEPENDENCY_DOWN} 3, circuit-open 9` },
		async observe(arm) {
			const guard = arm.circuit({ consecutiveFailures: 3, openForMs: 30_000 });
			let originCalls = 0;
			const outcomes: string[] = [];
			for (let caller = 0; caller < 12; caller++) {
				outcomes.push(
					await settleOutcome(
						arm,
						guard(async () => {
							originCalls++;
							throw new Error(DEPENDENCY_DOWN);
						}),
					),
				);
			}
			const count = (outcome: string) => outcomes.filter((seen) => seen === outcome).length;
			return {
				originCalls,
				outcome: `${DEPENDENCY_DOWN} ${count(DEPENDENCY_DOWN)}, circuit-open ${count('circuit-open')}`,
			};
		},
	},
	{
		id: 'circuit-recovers',
		workload: 'circuit open, waiting time over, dependency healthy, then two new failures',
		required: { originCalls: 7, outcome: 'circuit-open, then answered, then answered' },
		async observe(arm) {
			const circuit = await openCircuit(arm);
			const whileOpen = await circuit.callHealthy();
			await pause(AFTER_REOPENING_MS);
			const recovery = await circuit.callHealthy();
			await circuit.callFailing();
			await circuit.callFailing();
			const later = await circuit.callHealthy();
			return { originCalls: circuit.originCalls(), outcome: `${whileOpen}, then ${recovery}, then ${later}` };
		},
	},
	{
		id: 'circuit-reopens',
		workload: 'circuit open, waiting time over, dependency still failing',
		required: { originCalls: 4, outcome: `${DEPENDENCY_DOWN}, then circuit-open` },
		async observe(arm) {
			const circuit = await openCircuit(arm);
			await pause(AFTER_REOPENING_MS);
			const first = await circuit.callFailing();
			const next = await circuit.callFailing();
			return { originCalls: circuit.originCalls(), outcome: `${first}, then ${next}` };
		},
	},
	{
		id: 'time-limit',
		workload: 'a dependency that never answers, 40 ms limit',
		required: { originCalls: 1, outcome: 'timed-out, signal aborted' },
		async observe(arm) {
			const held = heldDependency();
			const giveUpWaiting = setTimeout(held.release, 1_000);
			let originCalls = 0;
			let seenSignal: AbortSignal | undefined;
			const outcome = await settleOutcome(
				arm,
				arm.timeLimit(40)(async (signal) => {
					originCalls++;
					seenSignal = signal;
					await held.released;
				}),
			);
			clearTimeout(giveUpWaiting);
			held.release();
			return { originCalls, outcome: `${outcome}, signal ${seenSignal?.aborted ? 'aborted' : 'untouched'}` };
		},
	},
	{
		id: 'retry-recovers',
		workload: 'two failures, then an answer, 4 attempts allowed',
		required: { originCalls: 3, outcome: 'answered' },
		async observe(arm) {
			const guard = arm.retryWithinBudget({
				budgetMs: 2_000,
				totalAttempts: 4,
				attemptMaxMs: 500,
				baseDelayMs: 5,
				maxDelayMs: 20,
			});
			let originCalls = 0;
			const outcome = await settleOutcome(
				arm,
				guard(async () => {
					originCalls++;
					if (originCalls < 3) throw new Error(DEPENDENCY_DOWN);
				}),
			);
			return { originCalls, outcome };
		},
	},
	{
		id: 'retry-gives-up',
		workload: 'a dependency that always fails, 4 attempts allowed',
		required: { originCalls: 4, outcome: DEPENDENCY_DOWN },
		async observe(arm) {
			const guard = arm.retryWithinBudget({
				budgetMs: 2_000,
				totalAttempts: 4,
				attemptMaxMs: 500,
				baseDelayMs: 5,
				maxDelayMs: 20,
			});
			let originCalls = 0;
			const outcome = await settleOutcome(
				arm,
				guard(async () => {
					originCalls++;
					throw new Error(DEPENDENCY_DOWN);
				}),
			);
			return { originCalls, outcome };
		},
	},
	{
		id: 'retry-within-budget',
		workload: 'a hanging dependency, 10 attempts of 500 ms allowed, 80 ms for all of them',
		required: { originCalls: 1, outcome: 'timed-out' },
		async observe(arm) {
			const guard = arm.retryWithinBudget({
				budgetMs: 80,
				totalAttempts: 10,
				attemptMaxMs: 500,
				baseDelayMs: 5,
				maxDelayMs: 20,
			});
			const held = heldDependency();
			const giveUpWaiting = setTimeout(held.release, 1_000);
			let originCalls = 0;
			const outcome = await settleOutcome(
				arm,
				guard(async () => {
					originCalls++;
					await held.released;
				}),
			);
			await pause(60);
			clearTimeout(giveUpWaiting);
			held.release();
			return { originCalls, outcome };
		},
	},
	{
		id: 'attempt-limit',
		workload: 'the first attempt hangs past its 40 ms limit, the second answers, 2 s for all of them',
		required: { originCalls: 2, outcome: 'answered' },
		async observe(arm) {
			const guard = arm.retryWithinBudget({
				budgetMs: 2_000,
				totalAttempts: 3,
				attemptMaxMs: 40,
				baseDelayMs: 5,
				maxDelayMs: 20,
			});
			const held = heldDependency();
			const giveUpWaiting = setTimeout(held.release, 1_000);
			let originCalls = 0;
			const outcome = await settleOutcome(
				arm,
				guard(async () => {
					originCalls++;
					if (originCalls === 1) await held.released;
				}),
			);
			clearTimeout(giveUpWaiting);
			held.release();
			return { originCalls, outcome };
		},
	},
	{
		id: 'refusal-not-retried',
		workload: 'a full pool behind a retry of 5 attempts',
		required: { originCalls: 1, outcome: 'pool-full after 1 attempt' },
		async observe(arm) {
			const pool = arm.pool({ concurrent: 1, queued: 0 });
			const retry = arm.retryWithinBudget({
				budgetMs: 2_000,
				totalAttempts: 5,
				attemptMaxMs: 500,
				baseDelayMs: 5,
				maxDelayMs: 20,
			});
			const held = heldDependency();
			let originCalls = 0;
			let attempts = 0;
			const occupying = pool(async () => {
				originCalls++;
				await held.released;
			});
			const outcome = await settleOutcome(
				arm,
				retry(() => {
					attempts++;
					return pool(async () => {
						originCalls++;
					});
				}),
			);
			held.release();
			await occupying;
			return { originCalls, outcome: `${outcome} after ${attempts} attempt` };
		},
	},
];

export const KNOWN_DIFFERENCES: readonly KnownDifference[] = [
	{
		id: 'recovery-burst',
		workload: '10 simultaneous callers when the waiting time ends, dependency still failing',
		async observe(arm) {
			const circuit = await openCircuit(arm);
			const beforeBurst = circuit.originCalls();
			await pause(AFTER_REOPENING_MS);
			await Promise.all(Array.from({ length: 10 }, () => circuit.callFailing()));
			const probes = circuit.originCalls() - beforeBurst;
			return { originCalls: probes, outcome: `${probes} of 10 reached the failing dependency` };
		},
	},
	{
		id: 'abandoned-while-waiting',
		workload: 'one caller holds the only slot, a second times out in the queue, then the slot frees',
		async observe(arm) {
			const pool = arm.pool({ concurrent: 1, queued: 1 });
			const held = heldDependency();
			let originCalls = 0;
			const occupying = pool(async () => {
				originCalls++;
				await held.released;
			});
			const waiting = await settleOutcome(
				arm,
				arm.timeLimit(30)((signal) =>
					pool(async () => {
						originCalls++;
					}, signal),
				),
			);
			held.release();
			await occupying;
			await pause(10);
			return {
				originCalls,
				outcome: `${waiting}, work ${originCalls === 1 ? 'dropped' : 'ran for nobody'}`,
			};
		},
	},
	{
		id: 'late-attempt',
		workload: 'a failing dependency whose 180 ms backoff outlasts the 40 ms budget',
		async observe(arm) {
			const guard = arm.retryWithinBudget({
				budgetMs: 40,
				totalAttempts: 2,
				attemptMaxMs: 500,
				baseDelayMs: 200,
				maxDelayMs: 200,
			});
			const drawJitter = Math.random;
			Math.random = () => 0.9;
			let originCalls = 0;
			try {
				await settleOutcome(
					arm,
					guard(async () => {
						originCalls++;
						throw new Error(DEPENDENCY_DOWN);
					}),
				);
				const whenRefused = originCalls;
				await pause(250);
				return { originCalls, outcome: `${originCalls - whenRefused} calls after the caller was refused` };
			} finally {
				Math.random = drawJitter;
			}
		},
	},
];

export interface ObservedContract extends ObservedBehaviour {
	id: string;
	met: boolean;
}

export async function observeSharedContracts(arm: ResilienceArm): Promise<ObservedContract[]> {
	const observed: ObservedContract[] = [];
	for (const contract of SHARED_CONTRACTS) {
		const behaviour = await contract.observe(arm);
		const met =
			behaviour.originCalls === contract.required.originCalls && behaviour.outcome === contract.required.outcome;
		observed.push({ id: contract.id, ...behaviour, met });
	}
	return observed;
}

export async function observeKnownDifferences(arm: ResilienceArm): Promise<(ObservedBehaviour & { id: string })[]> {
	const observed: (ObservedBehaviour & { id: string })[] = [];
	for (const difference of KNOWN_DIFFERENCES) {
		observed.push({ id: difference.id, ...(await difference.observe(arm)) });
	}
	return observed;
}

export const COMPARED_ARMS = ['unprotected', 'velociraptor', 'cockatiel'] as const;
export type ComparedArm = (typeof COMPARED_ARMS)[number];

export interface ExternalComparison {
	recordedAt: string;
	revision: string;
	sourcesDigest: string;
	environment: { node: string; platform: string; cpu: string; logicalCpus: number };
	alternative: { name: string; version: string; license: string; integrity: string };
	repetitions: { processesPerArm: number; batchesPerProcess: number; callsPerBatch: number; warmupCalls: number };
	contracts: Record<ComparedArm, ObservedContract[]>;
	differences: Record<ComparedArm, (ObservedBehaviour & { id: string })[]>;
	nanosecondsPerCall: {
		path: string;
		arms: Record<ComparedArm, { median: number; low: number; high: number }>;
		addedCostRatio: { ratio: number; low: number; high: number };
	}[];
}

export const recordedComparison = raw as ExternalComparison;
