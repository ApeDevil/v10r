import { beforeEach, describe, expect, it, vi } from 'vitest';

const fillEmptyGraph = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./seed', () => ({ fillEmptyGraph }));

const isEmpty = (nodes: string[]) => nodes.length === 0;

async function freshRefill() {
	vi.resetModules();
	return import('./refill');
}

describe('readFilledGraph', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	it('never writes while the graph holds something', async () => {
		const { readFilledGraph } = await freshRefill();
		expect(await readFilledGraph(async () => ['Svelte'], isEmpty)).toEqual(['Svelte']);
		expect(fillEmptyGraph).not.toHaveBeenCalled();
	});

	it('fills an empty graph once for views that arrive together, then reads again', async () => {
		const { readFilledGraph } = await freshRefill();
		let nodes: string[] = [];
		fillEmptyGraph.mockImplementationOnce(async () => {
			nodes = ['Svelte'];
		});
		const read = async () => nodes;
		expect(await Promise.all([readFilledGraph(read, isEmpty), readFilledGraph(read, isEmpty)])).toEqual([
			['Svelte'],
			['Svelte'],
		]);
		expect(fillEmptyGraph).toHaveBeenCalledTimes(1);
	});

	it('shows the empty graph when the fill fails, and tries again after the interval', async () => {
		const { readFilledGraph, REFILL_INTERVAL_MS } = await freshRefill();
		fillEmptyGraph.mockRejectedValueOnce(new Error('read-only'));
		const read = async (): Promise<string[]> => [];
		expect(await readFilledGraph(read, isEmpty, 0)).toEqual([]);
		await readFilledGraph(read, isEmpty, REFILL_INTERVAL_MS - 1);
		expect(fillEmptyGraph).toHaveBeenCalledTimes(1);
		await readFilledGraph(read, isEmpty, REFILL_INTERVAL_MS);
		expect(fillEmptyGraph).toHaveBeenCalledTimes(2);
	});
});
