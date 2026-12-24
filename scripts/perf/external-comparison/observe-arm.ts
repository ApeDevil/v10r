import {
	observeKnownDifferences,
	observeSharedContracts,
	type ResilienceArm,
} from '../../../src/lib/server/perf/external-comparison.ts';

const WARMUP_CALLS = 20_000;
const BATCHES = 30;
const CALLS_PER_BATCH = 2_000;

export interface ArmObservation {
	contracts: Awaited<ReturnType<typeof observeSharedContracts>>;
	differences: Awaited<ReturnType<typeof observeKnownDifferences>>;
	nanosecondsPerCall: Record<string, number>;
}

const answer = async () => 1;
const fail = async () => {
	throw new Error('dependency down');
};
const ignoreRefusal = () => {};

async function healthyPaths(arm: ResilienceArm): Promise<Record<string, () => Promise<unknown>>> {
	const pool = arm.pool({ concurrent: 4, queued: 4 });
	const circuit = arm.circuit({ consecutiveFailures: 3, openForMs: 30_000 });
	const timeLimit = arm.timeLimit(5_000);
	const retry = arm.retryWithinBudget({
		budgetMs: 5_000,
		totalAttempts: 3,
		attemptMaxMs: 1_000,
		baseDelayMs: 50,
		maxDelayMs: 500,
	});
	const openedCircuit = arm.circuit({ consecutiveFailures: 1, openForMs: 600_000 });
	await openedCircuit(fail).catch(ignoreRefusal);

	return {
		pool: () => pool(answer),
		circuit: () => circuit(answer),
		'time limit': () => timeLimit(answer),
		'retry within a budget': () => retry(answer),
		'circuit around pool around retry': () => circuit(() => pool(() => retry(answer))),
		'refusal by an open circuit': () => openedCircuit(answer).catch(ignoreRefusal),
	};
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function timePath(call: () => Promise<unknown>): Promise<number> {
	for (let i = 0; i < WARMUP_CALLS; i++) await call();
	const batches: number[] = [];
	for (let batch = 0; batch < BATCHES; batch++) {
		const from = process.hrtime.bigint();
		for (let i = 0; i < CALLS_PER_BATCH; i++) await call();
		batches.push(Number(process.hrtime.bigint() - from) / CALLS_PER_BATCH);
	}
	return median(batches);
}

export const REPETITIONS = {
	batchesPerProcess: BATCHES,
	callsPerBatch: CALLS_PER_BATCH,
	warmupCalls: WARMUP_CALLS,
};

export async function observeArm(arm: ResilienceArm): Promise<void> {
	const nanosecondsPerCall: Record<string, number> = {};
	const logOpening = console.error;
	console.error = () => {};
	for (const [path, call] of Object.entries(await healthyPaths(arm))) nanosecondsPerCall[path] = await timePath(call);
	const observation: ArmObservation = {
		contracts: await observeSharedContracts(arm),
		differences: await observeKnownDifferences(arm),
		nanosecondsPerCall,
	};
	console.error = logOpening;
	process.stdout.write(JSON.stringify(observation));
}
