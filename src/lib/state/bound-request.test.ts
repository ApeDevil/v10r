import { describe, expect, it } from 'vitest';
import { type BoundRequest, bindRequest } from './bound-request.ts';
import { OptimisticValue } from './optimistic.svelte.ts';

type Batch = string[];

class LostAnswer extends Error {}

function simulatedServer({ comparesBody = true } = {}) {
	const rows: string[] = [];
	const answers = new Map<string, { body: string; answer: number }>();
	const received: BoundRequest[] = [];
	const losses: ('before the work' | 'after the work')[] = [];
	return {
		rows,
		received,
		losses,
		async append(request: BoundRequest): Promise<number> {
			const loss = losses.shift();
			if (loss === 'before the work') throw new LostAnswer();
			received.push({ ...request });
			const known = answers.get(request.idempotencyKey);
			if (known && comparesBody && known.body !== request.body) throw new Error('422');
			if (!known) {
				rows.push(...(JSON.parse(request.body) as Batch));
				answers.set(request.idempotencyKey, { body: request.body, answer: rows.length });
			}
			if (loss === 'after the work') throw new LostAnswer();
			return known?.answer ?? rows.length;
		},
	};
}

function batchEditor(server: ReturnType<typeof simulatedServer>) {
	const saved = new OptimisticValue<Batch>([]);
	return {
		saved,
		send: (request: BoundRequest) =>
			saved.mutate({
				key: 'append-batch',
				request,
				apply: (rows) => [...rows, ...(JSON.parse(request.body) as Batch)],
				commit: async () => {
					await server.append(request);
				},
			}),
	};
}

async function failedRequest(outcome: ReturnType<ReturnType<typeof batchEditor>['send']>): Promise<BoundRequest> {
	const settled = await outcome;
	if (settled.ok || !settled.request) throw new Error('expected a failure that names its request');
	return settled.request;
}

describe('a retry after a lost answer', () => {
	it.each([
		'before the work',
		'after the work',
	] as const)('repeats the original key and body and works once, answer lost %s', async (loss) => {
		const server = simulatedServer();
		const editor = batchEditor(server);
		const batch: Batch = ['a', 'b'];
		const original = bindRequest(batch);
		server.losses.push(loss);

		const sent = await failedRequest(editor.send(original));
		batch[0] = 'edited';
		batch.push('c');
		expect(await editor.send(sent)).toEqual({ ok: true });

		for (const attempt of server.received) expect(attempt).toEqual(original);
		expect(server.rows).toEqual(['a', 'b']);
		expect(editor.saved.confirmed).toEqual(['a', 'b']);

		expect(await editor.send(bindRequest(['c']))).toEqual({ ok: true });
		expect(server.rows).toEqual(['a', 'b', 'c']);
	});

	it('gives a caller that joined the request that was really sent, not its own', async () => {
		const server = simulatedServer();
		const editor = batchEditor(server);
		server.losses.push('after the work');
		const first = bindRequest(['a']);
		const second = bindRequest(['a']);

		const outcomes = [editor.send(first), editor.send(second)];
		const retry = await failedRequest(outcomes[1]);
		expect(retry).toBe(first);
		await editor.send(retry);

		expect(server.rows).toEqual(['a']);
	});

	it('sends an edited batch made while the first is in flight instead of joining it', async () => {
		const server = simulatedServer();
		const editor = batchEditor(server);

		const outcomes = await Promise.all([editor.send(bindRequest(['a'])), editor.send(bindRequest(['b']))]);

		expect(outcomes).toEqual([{ ok: true }, { ok: true }]);
		expect(server.rows).toEqual(['a', 'b']);
		expect(editor.saved.confirmed).toEqual(['a', 'b']);
	});

	it('runs a deliberate new operation with equal content', async () => {
		const server = simulatedServer();
		const editor = batchEditor(server);

		await editor.send(bindRequest(['a']));
		await editor.send(bindRequest(['a']));

		expect(server.rows).toEqual(['a', 'a']);
	});
});

describe('bindRequest', () => {
	it('cannot be given other content afterwards', () => {
		const request = bindRequest(['a']);
		expect(() => Object.assign(request, { body: '["b"]' })).toThrow(TypeError);
		expect(request.body).toBe('["a"]');
	});
});

describe('what goes wrong without the binding or the server check', () => {
	it('works twice when the retry mints a new key', async () => {
		const server = simulatedServer();
		server.losses.push('after the work');
		await expect(server.append(bindRequest(['a']))).rejects.toThrow(LostAnswer);
		await server.append(bindRequest(['a']));
		expect(server.rows).toEqual(['a', 'a']);
	});

	it('reports an edit as saved that no row holds when the server does not compare the body', async () => {
		const server = simulatedServer({ comparesBody: false });
		const { idempotencyKey } = bindRequest([]);
		server.losses.push('after the work');
		await expect(server.append({ idempotencyKey, body: '["a"]' })).rejects.toThrow(LostAnswer);

		await expect(server.append({ idempotencyKey, body: '["a","edit"]' })).resolves.toBe(1);
		expect(server.rows).toEqual(['a']);
	});

	it('refuses the reused key when the server compares the body', async () => {
		const server = simulatedServer();
		const { idempotencyKey } = bindRequest([]);
		await server.append({ idempotencyKey, body: '["a"]' });

		await expect(server.append({ idempotencyKey, body: '["a","edit"]' })).rejects.toThrow('422');
		expect(server.rows).toEqual(['a']);
	});
});
