import { describe, expect, it, vi } from 'vitest';
import type { WebMcpModelContext } from '#lib/client-actions/model-context.ts';
import { publishSiteTools, SITE_TOOL_CALLS_PER_MINUTE } from './experience-site-tools.ts';
import { PRODUCT_BROWSER_EXPERIENCE, type ProductBrowserState } from './product-browser-experience.ts';

type Registered = Parameters<WebMcpModelContext['registerTool']>[0] & { signal?: AbortSignal };

function fakeContext() {
	const tools = new Map<string, Registered>();
	const context: WebMcpModelContext = {
		registerTool(tool, options) {
			tools.set(tool.name, { ...tool, signal: options?.signal });
		},
	};
	return { context, tools };
}

function page(start = '') {
	let state: ProductBrowserState = { classId: start };
	const go = vi.fn(async (next: ProductBrowserState) => {
		state = next;
	});
	return {
		host: {
			current: () => state,
			go,
			addressOf: (next: ProductBrowserState) => `https://example.test${PRODUCT_BROWSER_EXPERIENCE.snapshot(next).path}`,
			handoff: () => ({ mcp: { endpoint: 'https://example.test/api/mcp/experiences' } }),
		},
		go,
		state: () => state,
	};
}

describe('WebMCP site tools', () => {
	it('registers nothing where the browser has no WebMCP', () => {
		const publication = publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, page().host, { modelContext: null });
		expect(publication.published).toEqual([]);
	});

	it('registers every action plus a handoff, read-only ones marked so', () => {
		const { context, tools } = fakeContext();
		const publication = publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, page().host, { modelContext: context });
		expect(publication.published).toEqual([
			'product_browser_view',
			'product_browser_open',
			'product_browser_up',
			'product_browser_find',
			'product_browser_handoff',
		]);
		expect(tools.get('product_browser_view')?.annotations?.readOnlyHint).toBe(true);
		expect(tools.get('product_browser_open')?.annotations?.readOnlyHint).toBe(false);
		expect(tools.get('product_browser_open')?.description).toContain('Moves this page');
		for (const tool of tools.values()) expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
	});

	it('a move drives the page and answers with its new state', async () => {
		const { context, tools } = fakeContext();
		const browser = page();
		publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, browser.host, { modelContext: context });
		const answer = (await tools.get('product_browser_open')?.execute({ classId: 'heat-pump/air-to-water' })) as {
			ok: boolean;
			address: string;
			snapshot: { shown: unknown[] };
		};
		expect(browser.go).toHaveBeenCalledWith({ classId: 'heat-pump/air-to-water' });
		expect(answer.ok).toBe(true);
		expect(answer.address).toBe('https://example.test/showcases/3d/product-browser/heat-pump/air-to-water');
		expect(answer.snapshot.shown).toHaveLength(4);
		expect(JSON.parse(JSON.stringify(answer))).toEqual(answer);
	});

	it('a refusal does not move the page', async () => {
		const { context, tools } = fakeContext();
		const browser = page();
		publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, browser.host, { modelContext: context });
		const answer = (await tools.get('product_browser_up')?.execute({})) as { ok: boolean; refusal: string };
		expect(answer).toMatchObject({ ok: false, refusal: 'at_root' });
		expect(browser.go).not.toHaveBeenCalled();
	});

	it('find and handoff read without moving', async () => {
		const { context, tools } = fakeContext();
		const browser = page('heat-pump');
		publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, browser.host, { modelContext: context });
		const found = (await tools.get('product_browser_find')?.execute({ query: 'brine' })) as {
			answer: { matches: { id: string }[] };
		};
		expect(found.answer.matches[0].id).toBe('heat-pump/brine-to-water');
		const handoff = (await tools.get('product_browser_handoff')?.execute({})) as {
			handoff: { mcp: { endpoint: string } };
		};
		expect(handoff.handoff.mcp.endpoint).toContain('/api/mcp/experiences');
		expect(browser.go).not.toHaveBeenCalled();
	});

	it('a looping agent hits the budget', async () => {
		const { context, tools } = fakeContext();
		publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, page().host, { modelContext: context, now: () => 1000 });
		const view = tools.get('product_browser_view');
		for (let index = 0; index < SITE_TOOL_CALLS_PER_MINUTE; index++) await view?.execute({});
		expect(await view?.execute({})).toMatchObject({ ok: false, refusal: 'budget' });
	});

	it('leaving the page withdraws every tool through one signal', async () => {
		const { context, tools } = fakeContext();
		const publication = publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, page().host, { modelContext: context });
		const signals = new Set([...tools.values()].map((tool) => tool.signal));
		expect(signals.size).toBe(1);
		publication.dispose();
		expect([...signals][0]?.aborted).toBe(true);
		expect(await tools.get('product_browser_view')?.execute({})).toMatchObject({ ok: false, refusal: 'unpublished' });
	});

	it('a tool the browser refuses is not claimed as published', async () => {
		const { context } = fakeContext();
		const register = context.registerTool;
		context.registerTool = async (tool, options) => {
			if (tool.name === 'product_browser_up') throw new DOMException('duplicate', 'InvalidStateError');
			return register(tool, options);
		};
		const publication = publishSiteTools(PRODUCT_BROWSER_EXPERIENCE, page().host, { modelContext: context });
		await vi.waitFor(() => expect(publication.published).not.toContain('product_browser_up'));
		expect(publication.published).toHaveLength(4);
	});
});
