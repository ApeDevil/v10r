import { describe, expect, it } from 'vitest';
import { patternRegistryWithExplorer } from '../apps/pattern-explorer.ts';
import { PRODUCT_BROWSER_VIEW, PRODUCT_BROWSER_VIEW_URI } from '../apps/product-browser.ts';
import { modelingRegistry } from '../modeling/tools.ts';
import { distributionRegistry } from './distributions.ts';
import { EXPERIENCES_TOOL_NAMES, FIND_PRODUCT_CLASS, OPEN_PRODUCT_BROWSER } from './tools.ts';

const ORIGIN = 'https://www.v10r.dev';
/** The legacy distribution serves every experience tool today; the tool behaviour is the same in all three. */
const registry = distributionRegistry('experiences', ORIGIN);
const call = async (name: string, args: unknown) => registry.dispatch(name, args);

describe('isolation', () => {
	it('shares no tool and no resource with the Pattern MCP or MCP 3D', () => {
		const others = [patternRegistryWithExplorer(ORIGIN), modelingRegistry(ORIGIN)];
		for (const other of others) {
			const names = new Set(other.tools.map((tool) => tool.name));
			for (const name of EXPERIENCES_TOOL_NAMES) expect(names.has(name)).toBe(false);
			for (const view of other.views ?? [])
				for (const namespace of ['v10r-experiences', 'velociraptor', 'v10r-lab'])
					expect(view.uri.startsWith(`ui://${namespace}/`)).toBe(false);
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

	it('the anonymous distributions declare noauth, Lab declares its OAuth scope; the Pattern MCP and MCP 3D declare no scheme', () => {
		expect(registry.securitySchemes).toEqual([{ type: 'noauth' }]);
		expect(distributionRegistry('velociraptor', ORIGIN).securitySchemes).toEqual([{ type: 'noauth' }]);
		expect(distributionRegistry('v10r-lab', ORIGIN).securitySchemes).toEqual([
			{ type: 'oauth2', scopes: ['mcp:lab:use'] },
		]);
		for (const other of [patternRegistryWithExplorer(ORIGIN), modelingRegistry(ORIGIN)])
			expect(other.securitySchemes).toBeUndefined();
	});

	it('the View carries the 3D package and the published runtime, so its 3D stage fetches nothing', () => {
		expect(PRODUCT_BROWSER_VIEW.html).toContain('v10rPackage');
		expect(PRODUCT_BROWSER_VIEW.html).toContain('v10r.experience-package/1');
		expect(PRODUCT_BROWSER_VIEW.html).toContain(
			'Velociraptor 3D Product Browser: heat pump classes as original 3D glyphs',
		);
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

describe('list_experiences, open_experience, act_on_experience', () => {
	type Answer = {
		experience: { id: string; code: string };
		state: Record<string, unknown>;
		links: { address: string; state: string; picture?: string };
		answer?: { result: { code: string } };
	};

	it('lists E1–E6 with actions and initial states', async () => {
		const result = await call('list_experiences', {});
		const list = (result.structuredContent as { experiences: { code: string; actions: unknown[] }[] }).experiences;
		expect(list.map((entry) => entry.code)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6']);
		for (const entry of list) expect(entry.actions.length).toBeGreaterThan(0);
	});

	it('opens each generic experience at its initial state, with links', async () => {
		for (const id of ['static-image', 'pipe-specification', 'heat-flow-calculator', 'glyph-turntable', 'lit-cube']) {
			const result = await call('open_experience', { experience: id });
			expect(result.isError, id).toBeUndefined();
			const data = result.structuredContent as Answer;
			expect(data.experience.id).toBe(id);
			expect(data.links.address.startsWith(`${ORIGIN}/showcases/experiences/${id}`)).toBe(true);
			expect(data.links.state).toBe(`${ORIGIN}/api/experiences/${id}/state`);
		}
	});

	it('points the product browser to its own tool', async () => {
		const result = await call('open_experience', { experience: 'product-browser' });
		expect(result).toMatchObject({ isError: true, diag: 'invalid_args' });
		expect(result.content[0].text).toContain(OPEN_PRODUCT_BROWSER);
	});

	it('fills and submits the form, round-tripping through the state', async () => {
		const set = await call('act_on_experience', {
			experience: 'pipe-specification',
			action: 'set',
			input: { nominal: '25', length: 10, circuit: 'Floor 1' },
		});
		const filled = set.structuredContent as Answer;
		expect(filled.state.submitted).toBe(false);
		const submitted = await call('act_on_experience', {
			experience: 'pipe-specification',
			action: 'submit',
			state: filled.state,
		});
		const data = submitted.structuredContent as Answer;
		expect(data.state.submitted).toBe(true);
		expect(data.answer?.result.code).toMatch(/^HW-DN25-10/);
		expect(data.links.address).toContain('submitted=1');
	});

	it('a cross-field rule is refused with the field to fix', async () => {
		const result = await call('act_on_experience', {
			experience: 'pipe-specification',
			action: 'set',
			input: { nominal: '15', length: 80 },
		});
		expect(result.isError).toBe(true);
		const refusal = result.structuredContent as { issues: { field: string }[] };
		expect(refusal.issues.length).toBeGreaterThan(0);
	});

	it('refuses ambiguous or conflicting arguments instead of guessing', async () => {
		const both = await call('act_on_experience', {
			experience: 'heat-flow-calculator',
			action: 'view',
			state: {},
			address: `${ORIGIN}/showcases/experiences/heat-flow-calculator`,
		});
		expect(both).toMatchObject({ isError: true, diag: 'invalid_args' });
		const mismatch = await call('act_on_experience', {
			experience: 'lit-cube',
			action: 'view',
			address: `${ORIGIN}/showcases/experiences/heat-flow-calculator`,
		});
		expect(mismatch.content[0].text).toContain('belongs to "heat-flow-calculator"');
		const classAndAddress = await call(OPEN_PRODUCT_BROWSER, {
			classId: 'heat-pump',
			address: `${ORIGIN}/showcases/3d/product-browser/heat-pump/brine-to-water`,
		});
		expect(classAndAddress).toMatchObject({ isError: true, diag: 'invalid_args' });
	});

	it('refuses malformed input with a controlled error', async () => {
		for (const args of [
			{ experience: 'nope', action: 'view' },
			{ experience: 'lit-cube', action: '' },
			{ experience: 'lit-cube', action: 'set', input: [1] },
			{ experience: 'lit-cube', action: 'set', input: { yaw: 999 } },
			{ experience: 'lit-cube', action: 'set', input: { unknown: 1 } },
			{ experience: 'lit-cube', action: 'explode' },
			{ experience: 'lit-cube', action: 'view', state: 'not an object' },
			{ action: 'view', address: '/showcases/experiences/lit-cube?yaw=%E0%A4%A' },
			{ action: 'view', address: 'x'.repeat(5000) },
		]) {
			const result = await call('act_on_experience', args);
			expect(result.isError, JSON.stringify(args).slice(0, 80)).toBe(true);
			expect(result.content[0].text.length).toBeGreaterThan(0);
		}
	});

	it.each([
		['open_experience', { experience: 'lit-cube', address: 5 }],
		['act_on_experience', { experience: 'lit-cube', action: 'view', address: ['/x'] }],
		[OPEN_PRODUCT_BROWSER, { address: { url: '/x' } }],
	])('%s refuses an address that is not text instead of answering with the initial state', async (name, args) => {
		expect(await call(name, args)).toMatchObject({ isError: true, diag: 'invalid_args' });
	});

	it('a lenient address with a wrong value is refused through the tools, naming it', async () => {
		const result = await call('open_experience', {
			address: `${ORIGIN}/showcases/experiences/heat-flow-calculator?flow=hot`,
		});
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain('Flow');
	});

	it('two sessions never share state: each answer is a function of its arguments', async () => {
		const a = await call('act_on_experience', { experience: 'glyph-turntable', action: 'set', input: { yaw: 45 } });
		const b = await call('act_on_experience', { experience: 'glyph-turntable', action: 'view' });
		expect((a.structuredContent as Answer).state.yaw).toBe(45);
		expect((b.structuredContent as Answer).state.yaw).toBe(0);
	});
});
