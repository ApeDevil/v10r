import { describe, expect, it } from 'vitest';
import { patternRegistryWithExplorer } from '../apps/pattern-explorer.ts';
import { PRODUCT_BROWSER_VIEW, PRODUCT_BROWSER_VIEW_URI } from '../apps/product-browser.ts';
import { modelingRegistry } from '../modeling/tools.ts';
import { EXPERIENCES_TOOL_NAMES, experiencesRegistry, FIND_PRODUCT_CLASS, OPEN_PRODUCT_BROWSER } from './tools.ts';

const ORIGIN = 'https://www.v10r.dev';
const registry = experiencesRegistry(ORIGIN);
const call = async (name: string, args: unknown) => registry.dispatch(name, args);

describe('isolation', () => {
	it('shares no tool and no resource with the Pattern MCP or MCP 3D', () => {
		const others = [patternRegistryWithExplorer(ORIGIN), modelingRegistry(ORIGIN)];
		for (const other of others) {
			const names = new Set(other.tools.map((tool) => tool.name));
			for (const name of EXPERIENCES_TOOL_NAMES) expect(names.has(name)).toBe(false);
			for (const view of other.views ?? []) expect(view.uri.startsWith('ui://v10r-experiences/')).toBe(false);
		}
		expect(PRODUCT_BROWSER_VIEW_URI.startsWith('ui://v10r-experiences/')).toBe(true);
	});

	it('refuses the other surfaces’ tools', async () => {
		const result = await call('search_patterns', { query: '*' });
		expect(result.isError).toBe(true);
		expect(result.diag).toBe('unknown_tool');
	});

	it('every tool is annotated read-only and closed-world', () => {
		for (const name of EXPERIENCES_TOOL_NAMES) {
			expect(registry.annotations?.[name]).toEqual({
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			});
		}
	});

	it('the View fetches nothing: every CSP list is empty', () => {
		const csp = PRODUCT_BROWSER_VIEW.ui.csp ?? {};
		for (const list of Object.values(csp)) expect(list).toEqual([]);
		expect(PRODUCT_BROWSER_VIEW.html).toContain("connect-src 'none'");
	});
});

describe('open_product_browser', () => {
	it('opens the entry with no arguments', async () => {
		const result = await call(OPEN_PRODUCT_BROWSER, {});
		expect(result.isError).toBeUndefined();
		const data = result.structuredContent as { snapshot: { state: { classId: string } }; links: { address: string } };
		expect(data.snapshot.state.classId).toBe('');
		expect(data.links.address).toBe(`${ORIGIN}/showcases/3d/product-browser`);
	});

	it('takes a class id, and answers as text and as structured content', async () => {
		const result = await call(OPEN_PRODUCT_BROWSER, { classId: 'heat-pump/air-to-water/split' });
		const text = result.content[0].text;
		expect(text).toContain('Heat Pump › Air-to-Water › Split');
		expect(text).toContain(`${ORIGIN}/showcases/3d/product-browser/heat-pump/air-to-water/split`);
		expect(text).toContain('/api/experiences/product-browser/picture.svg?class=heat-pump%2Fair-to-water%2Fsplit');
		const data = result.structuredContent as { snapshot: { shown: { id: string }[] } };
		expect(data.snapshot.shown.map((entry) => entry.id)).toContain('heat-pump/air-to-water/split/outdoor-unit');
	});

	it('takes a website address on any origin and locale: the handoff from the site', async () => {
		const result = await call(OPEN_PRODUCT_BROWSER, {
			address: 'https://preview.example/de/showcases/3d/product-browser/heat-pump/brine-to-water',
		});
		const data = result.structuredContent as { snapshot: { state: { classId: string } } };
		expect(data.snapshot.state.classId).toBe('heat-pump/brine-to-water');
	});

	it('refuses an unknown class or a foreign address with a next step', async () => {
		const unknown = await call(OPEN_PRODUCT_BROWSER, { classId: 'heat-pump/fusion' });
		expect(unknown).toMatchObject({ isError: true, diag: 'not_found' });
		expect(unknown.content[0].text).toContain(FIND_PRODUCT_CLASS);
		const foreign = await call(OPEN_PRODUCT_BROWSER, { address: 'https://example.com/elsewhere' });
		expect(foreign).toMatchObject({ isError: true, diag: 'not_found' });
		const malformed = await call(OPEN_PRODUCT_BROWSER, { classId: 42 });
		expect(malformed).toMatchObject({ isError: true, diag: 'invalid_args' });
	});
});

describe('find_product_class', () => {
	it('returns class ids and a next call', async () => {
		const result = await call(FIND_PRODUCT_CLASS, { query: 'split outdoor' });
		const data = result.structuredContent as { matches: { id: string }[] };
		expect(data.matches[0].id).toBe('heat-pump/air-to-water/split/outdoor-unit');
		expect(result.content[0].text).toContain('open_product_browser');
	});

	it('an empty match is not an error; a missing query is', async () => {
		const empty = await call(FIND_PRODUCT_CLASS, { query: 'zeppelin' });
		expect(empty.isError).toBe(false);
		expect(empty.diag).toBe('empty');
		expect(await call(FIND_PRODUCT_CLASS, {})).toMatchObject({ isError: true, diag: 'invalid_args' });
	});
});
