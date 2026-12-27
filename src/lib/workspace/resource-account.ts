import {
	admitResources,
	type ResourceAllowance,
	type ResourceEstimate,
	type WorkspaceResource,
} from './resource-policy.ts';

export interface AllowancePlan extends Pick<ResourceAllowance, 'resource' | 'included' | 'basis'> {
	/** In UTC. `never`: the amount is given once. Stored bytes never reset; they are freed by deleting. */
	resets: 'never' | 'daily' | 'monthly';
	usedBasis: ResourceAllowance['basis'];
}

export interface ResourceUsage extends ResourceAllowance {
	/** Where `used` comes from. `basis` speaks of what is included, so an example limit can stand beside a measured use. */
	usedBasis: ResourceAllowance['basis'];
	/** The part of `used` that runs still under way have set aside. */
	held: number | 'unknown';
}

/** `repeated`: this run is known, nothing was counted again. `run-reused`: its identity belongs to another request. */
export type HoldAnswer = 'held' | 'repeated' | 'run-reused' | 'exhausted' | 'unknown';
export type SettleAnswer = 'settled' | 'repeated' | 'missing' | 'unknown';

export interface ResourceAccountOptions {
	plans: readonly AllowancePlan[];
	now?: () => number;
	/** False while the counts cannot be read or written. Nothing is admitted then. */
	available?: () => boolean;
}

export interface ResourceAccount {
	usage(): ResourceUsage[];
	setPlans(plans: readonly AllowancePlan[]): void;
	/** `held` is the part set aside for a project that is still arriving. */
	recordStoredBytes(bytes: number, held?: number): void;
	/** Freeing or keeping the size is always admitted, also over the limit. */
	admitStoredGrowth(bytes: number): 'admitted' | 'exhausted' | 'unknown';
	/** Sets the estimate aside before a run starts. */
	hold(run: string, estimates: readonly ResourceEstimate[]): HoldAnswer;
	/**
	 * Replaces the estimate by what the run used, at most the estimate, since no more was agreed to. An amount that is not
	 * reported stays counted as estimated. A run that did nothing reports zero.
	 */
	settle(run: string, spent: readonly ResourceEstimate[]): SettleAnswer;
}

interface Run {
	started: number;
	open: boolean;
	estimated: ReadonlyMap<WorkspaceResource, number>;
	counted: ReadonlyMap<WorkspaceResource, number>;
}

export function allowancePeriod(resets: AllowancePlan['resets'], at: number): { startsAt: number; endsAt: number } {
	if (resets === 'never') return { startsAt: Number.NEGATIVE_INFINITY, endsAt: Number.POSITIVE_INFINITY };
	const date = new Date(at);
	const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
	return resets === 'daily'
		? { startsAt: Date.UTC(year, month, day), endsAt: Date.UTC(year, month, day + 1) }
		: { startsAt: Date.UTC(year, month), endsAt: Date.UTC(year, month + 1) };
}

const isAmount = (amount: number) => Number.isFinite(amount) && amount >= 0;

function totals(estimates: readonly ResourceEstimate[]) {
	const sums = new Map<WorkspaceResource, number>();
	for (const { resource, amount } of estimates) sums.set(resource, (sums.get(resource) ?? 0) + amount);
	return sums;
}

const sameAmounts = (a: Run['estimated'], b: Run['estimated']) =>
	a.size === b.size && [...a].every(([resource, amount]) => b.get(resource) === amount);

export function createResourceAccount(options: ResourceAccountOptions): ResourceAccount {
	const { now = Date.now, available = () => true } = options;
	let plans = options.plans;
	let storedBytes = 0;
	let heldBytes = 0;
	const runs = new Map<string, Run>();

	/** A run counts where it began, also when it ends after a reset. It is remembered for one more period. */
	function forgetOldRuns() {
		const spending = plans.filter(({ resource }) => resource !== 'storage-bytes');
		const keptSince = Math.min(
			...spending.map(({ resets }) => allowancePeriod(resets, allowancePeriod(resets, now()).startsAt - 1).startsAt),
		);
		for (const [id, run] of runs) if (run.started < keptSince) runs.delete(id);
	}

	function usageOf({ usedBasis, resets, ...plan }: AllowancePlan): ResourceUsage {
		const { startsAt, endsAt } = allowancePeriod(resets, now());
		const allowance = {
			...plan,
			owner: 'service' as const,
			resetsAt: Number.isFinite(endsAt) ? new Date(endsAt).toISOString() : null,
			usedBasis,
		};
		if (!available()) return { ...allowance, used: 'unknown', held: 'unknown' };
		if (plan.resource === 'storage-bytes') return { ...allowance, used: storedBytes, held: heldBytes };
		let used = 0;
		let held = 0;
		for (const run of runs.values()) {
			if (run.started < startsAt) continue;
			const amount = run.counted.get(plan.resource) ?? 0;
			used += amount;
			if (run.open) held += amount;
		}
		return { ...allowance, used, held };
	}

	const usage = () => plans.map(usageOf);

	return {
		usage,

		setPlans(next) {
			plans = next;
		},

		recordStoredBytes(bytes, held = 0) {
			storedBytes = bytes;
			heldBytes = held;
		},

		admitStoredGrowth: (bytes) =>
			bytes <= 0 ? 'admitted' : admitResources(usage(), [{ resource: 'storage-bytes', amount: bytes }]),

		hold(run, estimates) {
			if (!available()) return 'unknown';
			const estimated = totals(estimates);
			const known = runs.get(run);
			if (known) return sameAmounts(known.estimated, estimated) ? 'repeated' : 'run-reused';
			if (estimated.has('storage-bytes')) return 'unknown';
			const admission = admitResources(usage(), estimates);
			if (admission !== 'admitted') return admission;
			forgetOldRuns();
			runs.set(run, { started: now(), open: true, estimated, counted: estimated });
			return 'held';
		},

		settle(id, spent) {
			if (!available()) return 'unknown';
			const run = runs.get(id);
			if (!run) return 'missing';
			if (!run.open) return 'repeated';
			const reported = totals(spent);
			const counted = new Map(
				[...run.estimated].map(([resource, estimate]) => {
					const amount = reported.get(resource) ?? estimate;
					return [resource, isAmount(amount) ? Math.min(amount, estimate) : estimate];
				}),
			);
			runs.set(id, { ...run, open: false, counted });
			return 'settled';
		},
	};
}
