/**
 * The distribution table's rules (#62): one implementation, deny-by-default promotion, a frozen
 * legacy contract, and no resource shared across distributions.
 */
import { describe, expect, it } from 'vitest';
import { V10R_LAB_SERVICE } from '#lib/server/auth/protected-mcp-services.ts';
import {
	DISTRIBUTIONS,
	distributionRegistry,
	distributionToolNames,
	LEGACY_EXPERIENCES_TOOLS,
	PROMOTION_CANDIDATES,
	type Promotion,
	V10R_LAB_SCOPE,
	VELOCIRAPTOR_PROMOTIONS,
} from './distributions.ts';
import { EXPERIENCES_TOOL_NAMES } from './tools.ts';

const ORIGIN = 'https://www.v10r.dev';
const approve = (tool: string): Promotion => ({ tool, approvedOn: '2026-12-08', approval: 'test' });

describe('promotion to Velociraptor', () => {
	it('every promotion names a candidate, and every candidate is an implemented tool', () => {
		for (const promotion of VELOCIRAPTOR_PROMOTIONS) expect(PROMOTION_CANDIDATES).toContain(promotion.tool);
		for (const candidate of PROMOTION_CANDIDATES) expect(EXPERIENCES_TOOL_NAMES).toContain(candidate);
	});

	it('serves exactly the promoted tools; nothing is public by being implemented', () => {
		expect(distributionToolNames('velociraptor', [])).toEqual([]);
		expect(distributionToolNames('velociraptor', [approve('open_product_browser')])).toEqual(['open_product_browser']);
	});

	it('ignores a promotion of a tool that is not a candidate (Lab-only stays Lab-only)', () => {
		expect(distributionToolNames('velociraptor', [approve('act_on_experience'), approve('no_such_tool')])).toEqual([]);
	});

	it('a promoted registry refuses every other tool and lists only the Views of its tools', async () => {
		const registry = distributionRegistry('velociraptor', ORIGIN, PROMOTION_CANDIDATES.map(approve));
		expect(registry.tools.map((tool) => tool.name)).toEqual([...PROMOTION_CANDIDATES]);
		expect(registry.views?.map((view) => view.uri)).toEqual(['ui://velociraptor/product-browser.html']);
		const refused = await registry.dispatch('list_experiences', {});
		expect(refused.isError).toBe(true);
		expect(refused.diag).toBe('unknown_tool');
	});
});

describe('v10r Lab', () => {
	it('serves every experience tool and both Views, in its own namespace', () => {
		const registry = distributionRegistry('v10r-lab', ORIGIN);
		expect(registry.tools.map((tool) => tool.name)).toEqual([...EXPERIENCES_TOOL_NAMES]);
		expect(registry.views?.map((view) => view.uri).sort()).toEqual([
			'ui://v10r-lab/experience.html',
			'ui://v10r-lab/product-browser.html',
		]);
	});

	it('declares the same scope the protected-resource entry requires, at the same path', () => {
		expect(V10R_LAB_SERVICE.scope).toBe(V10R_LAB_SCOPE);
		expect(V10R_LAB_SERVICE.path).toBe(DISTRIBUTIONS['v10r-lab'].path);
		expect(DISTRIBUTIONS['v10r-lab'].securitySchemes).toEqual([{ type: 'oauth2', scopes: [V10R_LAB_SCOPE] }]);
	});
});

describe('legacy experiences MCP', () => {
	it('keeps exactly its five tools and two Views, at their original URIs', () => {
		const registry = distributionRegistry('experiences', ORIGIN);
		expect(LEGACY_EXPERIENCES_TOOLS).toEqual([
			'open_product_browser',
			'find_product_class',
			'list_experiences',
			'open_experience',
			'act_on_experience',
		]);
		expect(registry.tools.map((tool) => tool.name).sort()).toEqual([...LEGACY_EXPERIENCES_TOOLS].sort());
		expect(registry.views?.map((view) => view.uri).sort()).toEqual([
			'ui://v10r-experiences/experience.html',
			'ui://v10r-experiences/product-browser.html',
		]);
	});
});

describe('one implementation, distinct resources', () => {
	it('every distribution serves the same View document under its own URI', () => {
		const documents = new Map<string, Set<string>>();
		for (const id of Object.keys(DISTRIBUTIONS) as (keyof typeof DISTRIBUTIONS)[]) {
			const registry = distributionRegistry(id, ORIGIN, PROMOTION_CANDIDATES.map(approve));
			for (const view of registry.views ?? []) {
				expect(view.uri.startsWith(`ui://${DISTRIBUTIONS[id].viewNamespace}/`)).toBe(true);
				const name = view.uri.split('/').pop() as string;
				documents.set(name, (documents.get(name) ?? new Set()).add(view.html));
			}
		}
		for (const [name, html] of documents) expect(html.size, name).toBe(1);
	});

	it('distributions answer the same call identically', async () => {
		const args = { classId: 'heat-pump/air-to-water/split' };
		const lab = await distributionRegistry('v10r-lab', ORIGIN).dispatch('open_product_browser', args);
		const legacy = await distributionRegistry('experiences', ORIGIN).dispatch('open_product_browser', args);
		const open = await distributionRegistry('velociraptor', ORIGIN, PROMOTION_CANDIDATES.map(approve)).dispatch(
			'open_product_browser',
			args,
		);
		expect(lab).toEqual(legacy);
		expect(open).toEqual(legacy);
	});
});
