import { describe, expect, it, vi } from 'vitest';

const budget = vi.hoisted(() => ({ asked: 0 }));
vi.mock('#lib/server/http/render-budget.ts', () => ({
	RENDER_REFUSED: 'busy',
	admitRender: async () => {
		budget.asked++;
		return 'file';
	},
}));

const { load } = await import('./+page.server');

async function answer(path: string): Promise<{ status: number; location: string }> {
	const event = {
		url: new URL(`https://www.v10r.dev${path}`),
		cookies: { get: () => undefined },
		request: new Request('https://www.v10r.dev'),
		locals: {},
		depends: () => {},
	};
	try {
		await (load as unknown as (e: typeof event) => Promise<unknown>)(event);
	} catch (thrown) {
		return thrown as { status: number; location: string };
	}
	throw new Error('expected a redirect');
}

describe('the Atlas perspective in the address', () => {
	it('sends a perspective the Atlas does not have to the address without it, before any render is admitted', async () => {
		budget.asked = 0;
		expect(await answer('/ontology?perspective=nonsense')).toMatchObject({ status: 308, location: '/ontology' });
		expect(await answer('/ontology?perspective=x1&id=caching')).toMatchObject({
			status: 308,
			location: '/ontology?id=caching',
		});
		expect(budget.asked).toBe(0);
	});

	it('admits a known perspective to the render budget', async () => {
		budget.asked = 0;
		expect(await answer('/ontology?perspective=wheel')).toMatchObject({ status: 307, location: '/ontology' });
		expect(budget.asked).toBe(1);
	});
});
