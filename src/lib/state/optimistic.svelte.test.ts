import { describe, expect, it, vi } from 'vitest';
import { isTemporaryId, OptimisticValue, temporaryId } from './optimistic.svelte';

/** A deferred the test resolves by hand, so "did the caller wait?" is observable. */
function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (cause: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

interface Row {
	id: string;
	name: string;
}

const rename = (id: string, name: string) => (rows: Row[]) => rows.map((r) => (r.id === id ? { ...r, name } : r));

describe('OptimisticValue', () => {
	it('shows the change before the server has answered', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);
		const server = deferred<void>();

		const settled = value.mutate({ key: 'rename:1', apply: rename('1', 'new'), commit: () => server.promise });

		// The whole point: visible now, confirmed later.
		expect(value.current[0].name).toBe('new');
		expect(value.confirmed[0].name).toBe('old');
		expect(value.status).toBe('pending');

		server.resolve();
		await settled;

		expect(value.confirmed[0].name).toBe('new');
		expect(value.status).toBe('idle');
	});

	it('drops the settled intent instead of folding it a second time', () => {
		// Pins the observable contract: a settled intent is gone, and the view agrees with
		// the confirmed value.
		//
		// It does NOT guard the bug that motivated it, and saying so is the point. With
		// `$state` instead of `$state.raw` the pending array is deeply proxied, an entry
		// read back is a PROXY of the object that went in, and an identity filter never
		// removes it — so the intent keeps folding on top of a base that already absorbed
		// it and a successful toggle lands back where it started. Svelte only WARNS
		// (`state_proxy_equality_mismatch`), so the code runs on and lies. This suite
		// passes either way: vitest's node environment does not reproduce the proxying.
		// It was found in a browser, and only a browser can find the next one.
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);

		return value.mutate({ key: 'rename:1', apply: rename('1', 'new'), commit: async () => {} }).then(() => {
			expect(value.pendingKeys).toEqual([]);
			expect(value.current[0].name).toBe('new');
			// Double-folding would show up here as the base and the view disagreeing.
			expect(value.current).toEqual(value.confirmed);
		});
	});

	it('re-folds correctly when the same key is mutated repeatedly', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'a' }]);
		const bump = (to: string) => ({ key: 'rename:1', apply: rename('1', to), commit: async () => {} });

		await value.mutate(bump('b'));
		await value.mutate(bump('c'));
		await value.mutate(bump('d'));

		expect(value.current[0].name).toBe('d');
		expect(value.pendingKeys).toEqual([]);
	});

	it('rolls back exactly when the commit fails', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);

		const outcome = await value.mutate({
			key: 'rename:1',
			apply: rename('1', 'new'),
			commit: async () => {
				throw new Error('409 conflict');
			},
		});

		expect(outcome).toEqual({ ok: false, error: expect.any(Error) });
		expect(value.current[0].name).toBe('old');
		expect(value.status).toBe('error');
		expect(value.error?.message).toBe('409 conflict');
	});

	it('keeps later intents applied when an earlier one rolls back', async () => {
		const value = new OptimisticValue<Row[]>([
			{ id: '1', name: 'a' },
			{ id: '2', name: 'b' },
		]);
		const first = deferred<void>();

		const failing = value.mutate({ key: 'rename:1', apply: rename('1', 'A'), commit: () => first.promise });
		const succeeding = value.mutate({ key: 'rename:2', apply: rename('2', 'B'), commit: async () => {} });

		first.reject(new Error('nope'));
		await Promise.all([failing, succeeding]);

		// Undo-in-place would have clobbered row 2 as well. Re-folding cannot.
		expect(value.current).toEqual([
			{ id: '1', name: 'a' },
			{ id: '2', name: 'B' },
		]);
	});

	it('executes a repeated intent ONCE — the second caller joins the first', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);
		const commit = vi.fn(async () => {});

		const [a, b] = await Promise.all([
			value.mutate({ key: 'rename:1', apply: rename('1', 'new'), commit }),
			value.mutate({ key: 'rename:1', apply: rename('1', 'new'), commit }),
		]);

		// A double-clicked button must not rename twice.
		expect(commit).toHaveBeenCalledTimes(1);
		expect(a).toEqual({ ok: true });
		expect(b).toEqual({ ok: true });
		expect(value.current[0].name).toBe('new');
	});

	it('sends writes to one target one at a time, so the server ends on what the screen shows', async () => {
		let onServer = false;
		const answers = [deferred<void>(), deferred<void>(), deferred<void>()];
		const sent: boolean[] = [];
		const value = new OptimisticValue(false);
		const set = (next: boolean) =>
			value.mutate({
				key: `set:${next}`,
				target: 'todo:1',
				apply: () => next,
				commit: async () => {
					const answer = answers[sent.push(next) - 1];
					await answer.promise;
					onServer = next;
				},
			});

		const clicks = [set(true), set(false), set(true)];
		const doubled = set(true);
		expect(value.current).toBe(true);
		for (const answer of answers) answer.resolve();
		await Promise.all([...clicks, doubled]);

		expect(sent).toEqual([true, false, true]);
		expect(onServer).toBe(true);
		expect(value.confirmed).toBe(true);
	});

	it('still sends the next write to a target after the one before it failed', async () => {
		const value = new OptimisticValue('a');
		const failed = value.mutate({
			key: 'b',
			target: 'row',
			apply: () => 'b',
			commit: async () => {
				throw new Error('refused');
			},
		});
		const next = value.mutate({ key: 'c', target: 'row', apply: () => 'c', commit: async () => {} });
		expect((await failed).ok).toBe(false);
		expect((await next).ok).toBe(true);
		expect(value.confirmed).toBe('c');
	});

	it('runs the same key again once the first has settled', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);
		const commit = vi.fn(async () => {});

		await value.mutate({ key: 'toggle:1', apply: (r) => r, commit });
		await value.mutate({ key: 'toggle:1', apply: (r) => r, commit });

		// Deduplication is for concurrency, not a permanent lockout.
		expect(commit).toHaveBeenCalledTimes(2);
	});

	it('adopts the server value over the optimistic one', async () => {
		const value = new OptimisticValue<Row[]>([{ id: 'tmp_x', name: 'draft' }]);

		await value.mutate({
			key: 'create:tmp_x',
			apply: (rows) => rows,
			// The server assigns the real id; the optimistic row carried a placeholder.
			commit: async () => [{ id: 'row_9', name: 'draft' }],
		});

		expect(value.current).toEqual([{ id: 'row_9', name: 'draft' }]);
	});

	it('re-folds pending intents over a reconcile from elsewhere', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);
		const server = deferred<void>();

		const settled = value.mutate({ key: 'rename:1', apply: rename('1', 'new'), commit: () => server.promise });
		// An unrelated refresh lands mid-flight.
		value.reconcile([{ id: '1', name: 'old-from-server' }]);

		// The in-flight rename must not flicker away.
		expect(value.current[0].name).toBe('new');

		server.resolve();
		await settled;
		expect(value.confirmed[0].name).toBe('new');
	});

	it('frees the key when the commit throws before returning a promise', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'old' }]);
		const broken = () => {
			throw new Error('could not build the request');
		};

		const failed = await value.mutate({ key: 'rename:1:new', apply: rename('1', 'new'), commit: broken });
		expect(failed.ok).toBe(false);
		expect(value.isPending('rename:1:new')).toBe(false);

		const retried = await value.mutate({ key: 'rename:1:new', apply: rename('1', 'new'), commit: async () => {} });
		expect(retried).toEqual({ ok: true });
		expect(value.confirmed[0].name).toBe('new');
	});

	it('keeps the newest intent on top when the responses arrive out of order', async () => {
		const value = new OptimisticValue<Row[]>([{ id: '1', name: 'a' }]);
		const older = deferred<void>();

		const first = value.mutate({ key: 'rename:1:b', apply: rename('1', 'b'), commit: () => older.promise });
		await value.mutate({ key: 'rename:1:c', apply: rename('1', 'c'), commit: async () => {} });

		expect(value.current[0].name).toBe('c');
		expect(value.confirmed[0].name).toBe('c');
		expect(value.pendingKeys).toEqual(['rename:1:b']);

		older.resolve();
		await first;

		expect(value.current[0].name).toBe('c');
		expect(value.confirmed[0].name).toBe('c');
		expect(value.status).toBe('idle');
	});

	it('keeps an older change to another row visible when a newer commit returns the whole value', async () => {
		const value = new OptimisticValue<Row[]>([
			{ id: '1', name: 'a' },
			{ id: '2', name: 'b' },
		]);
		const older = deferred<void>();

		const first = value.mutate({ key: 'rename:1:A', apply: rename('1', 'A'), commit: () => older.promise });
		await value.mutate({
			key: 'rename:2:B',
			apply: rename('2', 'B'),
			commit: async () => [
				{ id: '1', name: 'a' },
				{ id: '2', name: 'B (server)' },
			],
		});
		expect(value.current.map((r) => r.name)).toEqual(['A', 'B (server)']);

		older.resolve();
		await first;
		expect(value.confirmed.map((r) => r.name)).toEqual(['A', 'B (server)']);
	});

	it('does not apply a confirmed intent again over a refresh that already contains it', async () => {
		const value = new OptimisticValue<number>(0);
		const older = deferred<void>();
		const add = (amount: number) => (total: number) => total + amount;

		const first = value.mutate({ key: 'add:1', apply: add(1), commit: () => older.promise });
		await value.mutate({ key: 'add:10', apply: add(10), commit: async () => {} });
		value.reconcile(10);

		expect(value.confirmed).toBe(10);
		expect(value.current).toBe(11);

		older.reject(new Error('nope'));
		await first;
		expect(value.current).toBe(10);
	});

	it('keeps a change confirmed meanwhile when an older answer brings the whole value', async () => {
		const value = new OptimisticValue({ first: 'a', second: 'b' });
		const older = deferred<{ first: string; second: string }>();

		const first = value.mutate({ key: '1', apply: (v) => ({ ...v, first: 'A' }), commit: () => older.promise });
		await value.mutate({ key: '2', apply: (v) => ({ ...v, second: 'B' }), commit: async () => {} });
		older.resolve({ first: 'A', second: 'b' });

		expect(await first).toEqual({ ok: true, stale: true });
		expect(value.confirmed).toEqual({ first: 'A', second: 'B' });
	});

	it('drops a refresh that a confirmed change or a newer refresh has overtaken', async () => {
		const value = new OptimisticValue('a');
		const reads = [deferred<string>(), deferred<string>(), deferred<string>()];

		const beforeTheChange = value.refresh(() => reads[0].promise);
		await value.mutate({ key: 'b', apply: () => 'b', commit: async () => {} });
		reads[0].resolve('a');
		expect(await beforeTheChange).toBe(false);
		expect(value.current).toBe('b');

		const older = value.refresh(() => reads[1].promise);
		const newer = value.refresh(() => reads[2].promise);
		reads[2].resolve('c');
		expect(await newer).toBe(true);
		reads[1].resolve('b');
		expect(await older).toBe(false);
		expect(value.current).toBe('c');
	});

	it('reports which keys are in flight', () => {
		const value = new OptimisticValue<Row[]>([]);
		const server = deferred<void>();

		void value.mutate({ key: 'move:3', apply: (r) => r, commit: () => server.promise });

		expect(value.pendingKeys).toEqual(['move:3']);
		expect(value.isPending('move:3')).toBe(true);
		expect(value.isPending('move:4')).toBe(false);
		server.resolve();
	});
});

describe('temporaryId', () => {
	it('round-trips through the recognizer', () => {
		expect(isTemporaryId(temporaryId())).toBe(true);
		expect(isTemporaryId(temporaryId('row'))).toBe(true);
	});

	it('does not mistake a server id for a placeholder', () => {
		expect(isTemporaryId('row_9')).toBe(false);
		expect(isTemporaryId('c8067140')).toBe(false);
	});
});
