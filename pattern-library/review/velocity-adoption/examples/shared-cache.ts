export interface Store {
	get(key: string): Promise<string | null>;
	set(key: string, value: string, options: { expiresInSeconds: number; onlyIfAbsent?: boolean }): Promise<boolean>;
	delete(key: string): Promise<void>;
}
export interface Policy {
	name: string;
	freshSeconds: number;
	staleSeconds?: number;
	belongsTo: 'everyone' | 'owner';
	computeTimeoutMs?: number;
}
export interface Question {
	input: unknown;
	owner?: string;
}
export interface Answer<T> {
	value: T;
	stale: boolean;
	from: 'memory' | 'store' | 'origin';
}
export interface CacheParts {
	store: Store | null;
	now?: () => number;
	keepAlive?: (promise: Promise<unknown>) => void;
	maxInMemory?: number;
}

interface Kept<T = unknown> {
	value: T;
	at: number;
	freshSeconds: number;
}
interface Flight {
	result: Promise<unknown>;
	waiting: number;
	stop: AbortController;
}

const STORE_PATIENCE_MS = 500;
const LONGEST_CALCULATION_MS = 10_000;

function canonical(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
	if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
	const entries = Object.entries(value).filter(([, part]) => part !== undefined);
	entries.sort(([one], [other]) => (one < other ? -1 : 1));
	return `{${entries.map(([name, part]) => `${JSON.stringify(name)}:${canonical(part)}`).join()}}`;
}

function keyOf(policy: Policy, { input, owner }: Question): string {
	if (policy.belongsTo === 'owner' && !owner) throw new Error(`${policy.name} belongs to an owner, none was given`);
	if (policy.belongsTo === 'everyone' && owner !== undefined) throw new Error(`${policy.name} belongs to everyone`);
	return `cache:${canonical([policy.name, policy.belongsTo, owner ?? null, input])}`;
}

function endAfter<T>(work: Promise<T>, ms: number, stop?: AbortController): Promise<T> {
	const { promise, reject } = Promise.withResolvers<never>();
	const timer = setTimeout(() => {
		const late = new Error(`no answer within ${ms} ms`);
		stop?.abort(late);
		reject(late);
	}, ms);
	return Promise.race([work, promise]).finally(() => clearTimeout(timer));
}

export function openCache({ store, now = Date.now, keepAlive, maxInMemory = 500 }: CacheParts) {
	const memory = new Map<string, Kept>();
	const flights = new Map<string, Flight>();
	const renewals = new Set<string>();

	const ask = <T>(work: (from: Store) => Promise<T>, otherwise: T): Promise<T> =>
		store
			? endAfter((async () => work(store))(), STORE_PATIENCE_MS).catch(() => otherwise)
			: Promise.resolve(otherwise);
	const age = (kept: Kept) => (now() - kept.at) / 1000;
	const isFresh = (kept: Kept) => age(kept) <= kept.freshSeconds;
	const usable = (policy: Policy, kept: Kept | null | undefined) =>
		kept && age(kept) <= kept.freshSeconds + (policy.staleSeconds ?? 0) ? kept : null;

	function remember(key: string, kept: Kept): void {
		memory.delete(key);
		memory.set(key, kept);
		for (const oldest of memory.keys()) {
			if (memory.size <= maxInMemory) break;
			memory.delete(oldest);
		}
	}

	function fromMemory(policy: Policy, key: string): Kept | null {
		const kept = usable(policy, memory.get(key));
		if (kept) remember(key, kept);
		else memory.delete(key);
		return kept;
	}

	async function fromStore(policy: Policy, key: string): Promise<Kept | null> {
		const text = await ask((from) => from.get(key), null);
		try {
			const kept = JSON.parse(text ?? 'null');
			if (!kept || typeof kept.at !== 'number' || typeof kept.freshSeconds !== 'number' || !('value' in kept))
				return null;
			if (!usable(policy, kept)) return null;
			remember(key, kept);
			return kept;
		} catch {
			return null;
		}
	}

	async function calculate<T>(
		policy: Policy,
		key: string,
		compute: (signal: AbortSignal) => Promise<T>,
		stop: AbortController,
	) {
		const value = await endAfter(
			(async () => compute(stop.signal))(),
			policy.computeTimeoutMs ?? LONGEST_CALCULATION_MS,
			stop,
		);
		stop.signal.throwIfAborted();
		const kept: Kept<T> = { value, at: now(), freshSeconds: policy.freshSeconds * (0.95 + Math.random() * 0.1) };
		remember(key, kept);
		const expiresInSeconds = Math.ceil(kept.freshSeconds + (policy.staleSeconds ?? 0));
		await ask((to) => to.set(key, JSON.stringify(kept), { expiresInSeconds }), false);
		return kept;
	}

	function share<T>(key: string, work: (stop: AbortController) => Promise<T>, signal?: AbortSignal): Promise<T> {
		let flight = flights.get(key);
		if (!flight) {
			const stop = new AbortController();
			const started: Flight = { result: work(stop), waiting: 0, stop };
			flight = started;
			flights.set(key, started);
			started.result
				.finally(() => {
					if (flights.get(key) === started) flights.delete(key);
				})
				.catch(() => {});
		}
		const joined = flight;
		joined.waiting++;
		if (!signal) return joined.result as Promise<T>;
		return new Promise<T>((resolve, reject) => {
			const leave = () => {
				reject(signal.reason);
				if (--joined.waiting > 0 || flights.get(key) !== joined) return;
				flights.delete(key);
				joined.stop.abort(signal.reason);
			};
			signal.addEventListener('abort', leave, { once: true });
			(joined.result as Promise<T>).finally(() => signal.removeEventListener('abort', leave)).then(resolve, reject);
		});
	}

	async function renew<T>(policy: Policy, key: string, compute: (signal: AbortSignal) => Promise<T>): Promise<void> {
		if (renewals.has(key)) return;
		renewals.add(key);
		try {
			const longest = policy.computeTimeoutMs ?? LONGEST_CALCULATION_MS;
			const expiresInSeconds = Math.ceil((longest + STORE_PATIENCE_MS) / 1000);
			const claimed = await ask(
				(from) => from.set(`renewing:${key}`, '1', { expiresInSeconds, onlyIfAbsent: true }),
				true,
			);
			if (!claimed) return;
			const newer = await fromStore(policy, key);
			if (!newer || !isFresh(newer)) await calculate(policy, key, compute, new AbortController());
			await ask((from) => from.delete(`renewing:${key}`), undefined);
		} finally {
			renewals.delete(key);
		}
	}

	return {
		async read<T>(
			policy: Policy,
			question: Question,
			compute: (signal: AbortSignal) => Promise<T>,
			{ signal }: { signal?: AbortSignal } = {},
		): Promise<Answer<T>> {
			signal?.throwIfAborted();
			const key = keyOf(policy, question);
			const remembered = fromMemory(policy, key);
			const { kept, from } = remembered
				? { kept: remembered, from: 'memory' as const }
				: await share<{ kept: Kept; from: Answer<T>['from'] }>(
						key,
						async (stop) => {
							const stored = await fromStore(policy, key);
							if (stored) return { kept: stored, from: 'store' };
							return { kept: await calculate(policy, key, compute, stop), from: 'origin' };
						},
						signal,
					);
			const stale = from !== 'origin' && !isFresh(kept);
			if (stale) {
				const renewal = renew(policy, key, compute).catch(() => {});
				keepAlive?.(renewal);
			}
			return { value: kept.value as T, stale, from };
		},
	};
}
