/**
 * Optimistic mutation — apply the intent now, reconcile with the server after.
 *
 * The wait a user actually feels is the gap between acting and seeing the result, not
 * the round trip behind it. For a rename, a toggle, a reorder or a move, the outcome
 * is predictable, failure is uncommon and the change is reversible — so the interface
 * can show it immediately and let the authoritative write catch up.
 *
 * WHAT MUST NEVER GO THROUGH HERE: payments, deletions that cannot be undone,
 * permission and security changes, or anything whose server-side outcome the client
 * cannot predict. Authorization is never optimistic — the server stays the authority
 * and a rollback that "restores" a privilege the user never had is worse than a wait.
 * This module cannot tell those cases apart; the call site can, which is why the
 * judgement lives there.
 *
 * The confirmed value and the pending intents are stored SEPARATELY, and what the UI
 * reads is the fold of one over the other. That is what makes rollback exact: a
 * failed mutation is removed from the list and the next read simply does not include
 * it, even when later mutations were applied on top of it. Keeping a mutated copy and
 * trying to undo it in place is where optimistic UIs drift permanently out of sync.
 *
 * `apply` is therefore re-run on every read and MUST be pure — no fetches, no
 * mutation of `base`, no dependence on when it runs.
 *
 * Duplicate protection is the `key`. Two mutations with the same key are the same
 * intent: while the first is in flight the second joins it, so a double-clicked button
 * and a replayed action execute once. A retry after it settled runs again, and a failure
 * whose answer was lost may still have landed: re-read before trusting the rollback.
 */

import type { BoundRequest } from './bound-request.ts';

export type OptimisticStatus = 'idle' | 'pending' | 'error';

export interface OptimisticMutation<T> {
	/**
	 * Stable identity for this intent: what a double-click is recognised by.
	 *
	 * Derive it from what the mutation MEANS, target value included
	 * (`rename:file-7:notes.md`): a timestamp makes every double-click a distinct intent,
	 * and a key without the value drops a second, different rename. It is not a network
	 * idempotency key: a later, equal rename would get the first one's stored answer.
	 */
	key: string;
	/**
	 * What `commit` sends. A mutation with the same `key` joins only when its body is the same too,
	 * so an edited batch is sent instead of being answered by the batch before it.
	 */
	request?: BoundRequest;
	/**
	 * What this write replaces (`todo:7`). Writes to one target are sent one at a time, in the
	 * order they were made, so the server ends on the last one; and only the newest can be joined,
	 * so on → off → on keeps its third click. Leave it out where writes cannot overlap.
	 */
	target?: string;
	/** Produce the optimistic value from the confirmed one. Pure; re-run on every read. */
	apply: (base: T) => T;
	/**
	 * The authoritative write.
	 *
	 * Resolve with the server's confirmed value to reconcile against it — that is how a
	 * server-assigned id replaces a temporary one. It replaces the whole confirmed value, so
	 * it is adopted only if nothing else was confirmed while it was under way. Otherwise, or
	 * when it resolves with nothing, the optimistic value is accepted in issue order.
	 */
	// `undefined` cannot express this: the common case is `async () => {}`, whose type is
	// Promise<void>, and it would not typecheck against Promise<T | undefined>.
	// biome-ignore lint/suspicious/noConfusingVoidType: "resolve with nothing" is the contract
	commit: () => Promise<T | void>;
}

/** `stale`: saved, but the answer cannot be ordered against another one. `refresh` to see what the server holds. */
export type OptimisticOutcome =
	| { ok: true; stale?: true }
	/** `request`: the one that was sent, also for a caller that joined. After a lost answer retry with it, not a new one. */
	| { ok: false; error: Error; request?: BoundRequest };

interface PendingIntent<T> {
	/** Monotonic within one OptimisticValue. Identity by primitive, never by object reference. */
	seq: number;
	key: string;
	apply: (base: T) => T;
	/** The server accepted it, but an older intent is still in flight, so it keeps its place in the order. */
	settled?: boolean;
}

/** Temporary client-side id for a row the server has not assigned one to yet. */
export function temporaryId(prefix = 'tmp'): string {
	return `${prefix}_${crypto.randomUUID()}`;
}

export function isTemporaryId(id: string): boolean {
	return /^[a-z0-9-]+_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export class OptimisticValue<T> {
	/** What the server confirmed, up to the oldest intent still in flight. Never speculative. */
	#base = $state.raw<T>(undefined as T);
	/**
	 * `$state.raw`, not `$state`, and the distinction is load-bearing.
	 *
	 * A deep `$state` proxies the array AND the intents inside it, so an intent read back
	 * out is a PROXY of the object that went in, and `p !== intent` is true for the very
	 * entry it is meant to match. The intent then never leaves the list: it keeps folding
	 * on top of a base that has already absorbed it, and a successful toggle lands back
	 * where it started. Svelte only warns (`state_proxy_equality_mismatch`) and the code
	 * runs on, which is the worst kind of failure — this was caught in a browser, not by
	 * the unit tests.
	 *
	 * The list is always REPLACED, never mutated in place, so raw is the honest
	 * declaration anyway. Entries are matched by `seq` regardless: identity by a primitive
	 * survives a future change of mind about the rune.
	 */
	#pending = $state.raw<PendingIntent<T>[]>([]);
	#nextSeq = 0;
	#changes = 0;
	#replacedAt = 0;
	#reads = 0;
	#error = $state<Error | null>(null);
	/** Target (or key, without one) → its newest unsettled mutation, to join or to wait for. */
	#inFlight = new Map<string, { key: string; body?: string; seq: number; outcome: Promise<OptimisticOutcome> }>();

	constructor(initial: T) {
		this.#base = initial;
	}

	/** What the interface shows: confirmed state with every pending intent folded on top. */
	get current(): T {
		return this.#pending.reduce((value, intent) => intent.apply(value), this.#base);
	}

	/** What the server has confirmed, with nothing speculative applied. */
	get confirmed(): T {
		return this.#pending.reduce((value, intent) => (intent.settled ? intent.apply(value) : value), this.#base);
	}

	get status(): OptimisticStatus {
		if (this.#pending.length > 0) return 'pending';
		return this.#error ? 'error' : 'idle';
	}

	/** The last failure, until the next mutation starts. Null when nothing has failed. */
	get error(): Error | null {
		return this.#error;
	}

	/** Keys of the intents currently in flight — for per-row pending affordances. */
	get pendingKeys(): string[] {
		return [...new Set(this.#pending.filter((intent) => !intent.settled).map((intent) => intent.key))];
	}

	isPending(key: string): boolean {
		return this.pendingKeys.includes(key);
	}

	/**
	 * Replace the confirmed value — a fresh load, an invalidation, a pushed update.
	 *
	 * Pending intents are deliberately KEPT and re-folded on top. A reconcile that
	 * dropped them would make an in-flight rename flicker back to the old name the
	 * moment an unrelated refresh landed. Settled ones go: `next` is newer than their answer.
	 */
	reconcile(next: T): void {
		this.#replacedAt = ++this.#changes;
		this.#base = next;
		this.#pending = this.#pending.filter((intent) => !intent.settled);
	}

	/**
	 * Read the server's value and `reconcile` with it, unless a change was confirmed or a newer read
	 * started meanwhile: the answer may then predate it. False when dropped; rejects when `load` does.
	 */
	async refresh(load: () => Promise<T>): Promise<boolean> {
		const read = ++this.#reads;
		const since = this.#changes;
		const next = await load();
		if (read !== this.#reads || since < this.#changes) return false;
		this.reconcile(next);
		return true;
	}

	/** Discard the recorded failure without touching state. */
	clearError(): void {
		this.#error = null;
	}

	async mutate(mutation: OptimisticMutation<T>): Promise<OptimisticOutcome> {
		const lane = mutation.target ?? mutation.key;
		const newest = this.#inFlight.get(lane);
		const body = mutation.request?.body;
		if (newest?.key === mutation.key && newest.body === body) return newest.outcome;

		this.#error = null;
		const intent: PendingIntent<T> = { seq: this.#nextSeq++, key: mutation.key, apply: mutation.apply };
		this.#pending = [...this.#pending, intent];

		const settle = (async (): Promise<OptimisticOutcome> => {
			let since = 0;
			try {
				// Awaited through a wrapper so a synchronous throw also settles after the key is registered.
				const confirmed = await (async () => {
					if (newest) await newest.outcome;
					since = this.#changes;
					return mutation.commit();
				})();
				const stale = since < (confirmed === undefined ? this.#replacedAt : this.#changes);
				const accepted = confirmed === undefined || stale;
				this.#settle(intent.seq, accepted);
				if (accepted) this.#changes++;
				else this.reconcile(confirmed as T);
				return stale ? { ok: true, stale } : { ok: true };
			} catch (cause) {
				// Rollback: dropping the intent is the whole undo. Later intents stay applied
				// because they are folded over the unchanged base.
				this.#settle(intent.seq, false);
				const error = cause instanceof Error ? cause : new Error(String(cause));
				this.#error = error;
				return mutation.request ? { ok: false, error, request: mutation.request } : { ok: false, error };
			} finally {
				if (this.#inFlight.get(lane)?.seq === intent.seq) this.#inFlight.delete(lane);
			}
		})();

		this.#inFlight.set(lane, { key: mutation.key, body, seq: intent.seq, outcome: settle });
		return settle;
	}

	/**
	 * Mark one intent accepted, or drop it, then fold every accepted intent with nothing older in
	 * flight into the base. Folding in ISSUE order, not in the order the responses arrive, is what
	 * keeps a late answer from overwriting a newer change.
	 */
	#settle(seq: number, accepted: boolean): void {
		const next = accepted
			? this.#pending.map((p) => (p.seq === seq ? { ...p, settled: true } : p))
			: this.#pending.filter((p) => p.seq !== seq);
		const open = next.findIndex((p) => !p.settled);
		const confirmed = open < 0 ? next : next.slice(0, open);
		this.#base = confirmed.reduce((value, p) => p.apply(value), this.#base);
		this.#pending = next.slice(confirmed.length);
	}
}
