import { describe, expect, it, vi } from 'vitest';

const limiterState = vi.hoisted(() => ({ success: true }));
vi.mock('#lib/server/http/rate-limit.ts', async (original) => ({
	...(await original<Record<string, unknown>>()),
	createLocalLimiter: () => ({ limit: async () => ({ success: limiterState.success, reset: 0 }) }),
	rateLimitResponse: () => new Response('{}', { status: 429 }),
}));
const surface = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock('$app/env/private', async (original) => ({
	...(await original<Record<string, unknown>>()),
	get EXPERIENCES_SURFACE() {
		return surface.value;
	},
}));
/** The ledger as the test sets it: empty (as shipped) or with the candidates promoted. */
const ledger = vi.hoisted(() => ({ promoted: false }));
vi.mock('#lib/server/mcp/experiences/distributions.ts', async (original) => {
	const real = await original<typeof import('#lib/server/mcp/experiences/distributions.ts')>();
	const promotions = () =>
		ledger.promoted
			? real.PROMOTION_CANDIDATES.map((tool) => ({ tool, approvedOn: '2026-12-08', approval: 'test' }))
			: [];
	return {
		...real,
		distributionToolNames: (id: Parameters<typeof real.distributionToolNames>[0]) =>
			real.distributionToolNames(id, promotions()),
		distributionRegistry: (id: Parameters<typeof real.distributionRegistry>[0], origin: string) =>
			real.distributionRegistry(id, origin, promotions()),
	};
});

const { GET, POST } = await import('./+server');

type PostEvent = Parameters<typeof POST>[0];
function rpc(method: string, params?: unknown) {
	const request = new Request('http://localhost/api/mcp/velociraptor', {
		method: 'POST',
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': '2025-11-25',
		},
	});
	return POST({ request, getClientAddress: () => '127.0.0.1' } as unknown as PostEvent);
}
const get = () => GET({} as unknown as Parameters<typeof GET>[0]);

describe('/api/mcp/velociraptor, nothing promoted (as shipped)', () => {
	it('answers 404 not_released to GET and POST, before any work', async () => {
		ledger.promoted = false;
		const post = await rpc('tools/list');
		expect(post.status).toBe(404);
		expect((await post.json()).error.code).toBe('not_released');
		expect((await get()).status).toBe(404);
	});
});

describe('/api/mcp/velociraptor, candidates promoted', () => {
	it('names itself velociraptor', async () => {
		ledger.promoted = true;
		const body = await (
			await rpc('initialize', {
				protocolVersion: '2025-11-25',
				capabilities: {},
				clientInfo: { name: 't', version: '1' },
			})
		).json();
		expect(body.result.serverInfo.name).toBe('velociraptor');
		expect(body.result.instructions).toContain('v10r.dev 3D Product Browser');
	});

	it('lists only the promoted tools, each noauth and read-only, the browser bound to its own View', async () => {
		ledger.promoted = true;
		const tools = (await (await rpc('tools/list')).json()).result.tools as {
			name: string;
			annotations?: { readOnlyHint?: boolean };
			_meta?: { securitySchemes?: unknown; ui?: { resourceUri?: string } };
		}[];
		expect(tools.map((tool) => tool.name).sort()).toEqual(['find_product_class', 'open_product_browser']);
		for (const tool of tools) {
			expect(tool._meta?.securitySchemes).toEqual([{ type: 'noauth' }]);
			expect(tool.annotations?.readOnlyHint).toBe(true);
		}
		expect(tools.find((tool) => tool.name === 'open_product_browser')?._meta?.ui?.resourceUri).toBe(
			'ui://velociraptor/product-browser.html',
		);
	});

	it('serves its View, and none of the Lab-only or legacy resources', async () => {
		ledger.promoted = true;
		const own = await (await rpc('resources/read', { uri: 'ui://velociraptor/product-browser.html' })).json();
		expect(own.result.contents[0].mimeType).toBe('text/html;profile=mcp-app');
		expect(own.result.contents[0]._meta.ui.domain).toBe('https://www.v10r.dev');
		for (const uri of [
			'ui://velociraptor/experience.html',
			'ui://v10r-lab/product-browser.html',
			'ui://v10r-experiences/product-browser.html',
		]) {
			const body = await (await rpc('resources/read', { uri })).json();
			expect(body.error, uri).toBeDefined();
		}
	});

	it('refuses a Lab-only tool', async () => {
		ledger.promoted = true;
		const body = await (await rpc('tools/call', { name: 'list_experiences', arguments: {} })).json();
		expect(body.error ?? body.result.isError).toBeTruthy();
	});

	it('opens the product browser at a class, answering with its v10r.dev address', async () => {
		ledger.promoted = true;
		const body = await (
			await rpc('tools/call', { name: 'open_product_browser', arguments: { classId: 'heat-pump/air-to-water/split' } })
		).json();
		expect(body.result.structuredContent.snapshot).toBeDefined();
		expect(body.result.structuredContent.links.address).toContain('/heat-pump/air-to-water/split');
		expect(body.result._meta.surface).toBe('velociraptor');
	});

	it('obeys the experiences off switch and the shared anonymous gate', async () => {
		ledger.promoted = true;
		surface.value = 'off';
		expect((await rpc('tools/list')).status).toBe(404);
		surface.value = undefined;
		limiterState.success = false;
		expect((await rpc('tools/list')).status).toBe(429);
		limiterState.success = true;
		expect((await get()).status).toBe(405);
	});
});
