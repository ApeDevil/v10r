import { describe, it } from 'vitest';
import { EDITORS } from './editors.ts';
import { everyOrder } from './every-order.ts';

describe('trace', () => {
	it.each(Object.entries(EDITORS))('%s', async (name, create) => {
		for (const s of [{ steps: 5, tabs: 1, interruptions: true },{ steps: 4, tabs: 2, interruptions: false }] as const) {
			const t = performance.now();
			console.log(name, s, await everyOrder(create, s), performance.now() - t);
		}
	}, 60000);
});
