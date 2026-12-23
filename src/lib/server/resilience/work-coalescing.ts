/**
 * Bounded work coalescing — equal expensive work runs once, distinct expensive work runs within a
 * declared budget, and nothing waits in an implicit queue.
 *
 * Two mechanisms already exist and this is neither of them:
 *
 *   `coalesce` (`cache/singleflight.ts`) joins equal work, but lets any number of DISTINCT keys run
 *   at once: right for a cache rebuild, where a loser computes rather than waits.
 *   `defineBulkhead` (`bulkhead.ts`) caps concurrency, but runs two equal requests twice.
 *
 * For a render, an export or an audition that costs seconds of CPU and a worker each, both halves are
 * needed, decided in ONE step: a request either joins a run of exactly the same work (no new slot),
 * or takes a free slot, or is refused before anything is allocated. Lookup, admission and
 * registration happen synchronously in the same turn, so two callers can never both see a free slot
 * for the last one, and a request can never start a second run of work already running.
 *
 * Exact identity is the caller's job and the most important input: the `work` key must name every
 * input that changes the output (source revision, parameters, toolchain), and the `scope` names whose
 * result it is (owner, tenant, authorization). A run is only joined when both match, so a result is
 * never handed across owners. A key that leaves an input out hands a caller someone else's answer.
 *
 * Failure and cancellation: every participant receives the run's own result or rejection; nothing is
 * memoized, so the next request after a failure starts fresh. A participant that gives up (its
 * `signal` aborts) leaves without affecting the others; when the LAST participant leaves, the run's
 * own signal aborts so the work can stop, and the run can no longer be joined: the next equal request
 * starts fresh in a free slot instead of inheriting a cancellation. The slot is released when the
 * work settles, whatever the outcome, so a failed or abandoned run never holds a claim. In-process
 * only: across instances the same rule needs a shared claim with an expiry (see `claimRefresh`), and
 * the fleet-wide bound is the platform's concurrency setting.
 */
import { ResilienceError } from './errors';

export interface WorkCoalescingPolicy {
	name: string;
	/** Distinct runs allowed at once. A request past it is refused; there is no queue. */
	maxConcurrent: number;
}

/** What makes two requests the same work: the full output identity, and whose result it is. */
export interface WorkIdentity {
	/** Every input that changes the output, already canonical (e.g. a derivation key). */
	work: string;
	/** Owner or authorization scope; results are never shared across scopes. */
	scope: string;
}

export interface WorkCoalescing {
	readonly name: string;
	/** Runs holding a slot, including abandoned ones whose work has not settled yet. */
	readonly running: number;
	/** Participants in the run for `identity`, 0 when none. Diagnostics and tests. */
	participants(identity: WorkIdentity): number;
	/**
	 * Join the run of `identity`, start one in a free slot, or reject with `bulkhead_full`.
	 * `work` receives a signal that aborts once every participant has left.
	 */
	run<T>(identity: WorkIdentity, work: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T>;
}

interface Run {
	result: Promise<unknown>;
	participants: number;
	abandon: AbortController;
}

const identityKey = (identity: WorkIdentity) => JSON.stringify([identity.scope, identity.work]);

export function defineWorkCoalescing(policy: WorkCoalescingPolicy): WorkCoalescing {
	const maxConcurrent = Math.max(1, policy.maxConcurrent);
	const runs = new Map<string, Run>();
	let slotsHeld = 0;

	function participate<T>(key: string, entry: Run, signal: AbortSignal | undefined): Promise<T> {
		entry.participants++;
		let left = false;
		const leave = () => {
			if (left) return;
			left = true;
			entry.participants--;
			if (entry.participants > 0 || runs.get(key) !== entry) return;
			runs.delete(key);
			entry.abandon.abort();
		};
		if (!signal) return (entry.result as Promise<T>).finally(leave);
		if (signal.aborted) {
			leave();
			return Promise.reject(signal.reason);
		}
		return new Promise<T>((resolve, reject) => {
			const onAbort = () => {
				leave();
				reject(signal.reason);
			};
			signal.addEventListener('abort', onAbort, { once: true });
			(entry.result as Promise<T>).then(
				(value) => {
					signal.removeEventListener('abort', onAbort);
					leave();
					resolve(value);
				},
				(error: unknown) => {
					signal.removeEventListener('abort', onAbort);
					leave();
					reject(error);
				},
			);
		});
	}

	return {
		name: policy.name,
		get running() {
			return slotsHeld;
		},
		participants(identity) {
			return runs.get(identityKey(identity))?.participants ?? 0;
		},
		run<T>(identity: WorkIdentity, work: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
			const key = identityKey(identity);
			const existing = runs.get(key);
			if (existing) return participate<T>(key, existing, signal);
			if (signal?.aborted) return Promise.reject(signal.reason);
			if (slotsHeld >= maxConcurrent) {
				return Promise.reject(
					new ResilienceError('bulkhead_full', `${policy.name} is at capacity (${maxConcurrent} distinct runs)`),
				);
			}
			const abandon = new AbortController();
			let settle!: (started: Promise<T>) => void;
			const entry: Run = {
				result: new Promise<T>((resolve) => {
					settle = resolve;
				}).finally(() => {
					slotsHeld--;
					if (runs.get(key) === entry) runs.delete(key);
				}),
				participants: 0,
				abandon,
			};
			// Claimed before the work starts: the slot and the identity are taken in this turn, so a
			// re-entrant or concurrent request for the same work joins instead of starting it again.
			runs.set(key, entry);
			slotsHeld++;
			const joined = participate<T>(key, entry, signal);
			settle((async () => work(abandon.signal))());
			return joined;
		},
	};
}
