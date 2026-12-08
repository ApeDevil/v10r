/**
 * MCP DISTRIBUTIONS of the experience tools — one implementation (`tools.ts`, the Views in
 * `../apps/`), several endpoints that differ only in who may call them and which tools they serve.
 * Decision record: docs/blueprint/experiences/mcp-distributions.md (#62).
 *
 * | Distribution | Endpoint | Access | Tools |
 * |---|---|---|---|
 * | **v10r Lab** | `/api/mcp/v10r-lab` | OAuth (`mcp:lab:use`) + owner (`ADMIN_USER_ID`) | every experience tool |
 * | **Velociraptor** | `/api/mcp/velociraptor` | anonymous (`noauth`) | the promoted tools only |
 * | experiences (legacy) | `/api/mcp/experiences` | anonymous (`noauth`) | its frozen set, never more |
 *
 * Deny by default. A tool reaches Velociraptor only through an entry in `VELOCIRAPTOR_PROMOTIONS`,
 * which records the owner's approval by name and date. Being implemented, served in Lab or
 * deployed promotes nothing. A tool can be a promotion candidate (`PROMOTION_CANDIDATES`, prepared
 * for review) and still be served nowhere public. While no tool is promoted the Velociraptor
 * endpoint answers 404 `not_released`.
 *
 * The legacy experiences MCP keeps exactly the five tools and two Views it served when Lab was
 * split off (2026-12-08), so its existing users keep their contract and nothing new leaks through
 * it. It is a compatibility mapping over the same code, not a third service; its retirement is the
 * owner's decision.
 *
 * Each distribution names its own `ui://` namespace, so a host never confuses one distribution's
 * resource with another's; the documents themselves are the same bytes.
 *
 * Pure: no framework, no environment, no database. The routes add access and limits.
 */
import type { AppView, SecurityScheme } from '#mcp/tool-server.ts';
import { EXPERIENCE_VIEW } from '../apps/experience.ts';
import { PRODUCT_BROWSER_VIEW } from '../apps/product-browser.ts';
import { errorResult, type ToolRegistry } from '../types';
import {
	ACT_ON_EXPERIENCE,
	dispatchExperienceTool,
	EXPERIENCE_TOOLS,
	EXPERIENCES_TOOL_NAMES,
	FIND_PRODUCT_CLASS,
	LIST_EXPERIENCES,
	OPEN_EXPERIENCE,
	OPEN_PRODUCT_BROWSER,
	READ_ONLY,
} from './tools.ts';

export type DistributionId = 'v10r-lab' | 'velociraptor' | 'experiences';

/** The OAuth scope of v10r Lab; its protected-resource entry is `V10R_LAB_SERVICE` (auth). */
export const V10R_LAB_SCOPE = 'mcp:lab:use';

export interface McpDistribution {
	id: DistributionId;
	/** The MCP server name (`serverInfo.name`). */
	serverName: string;
	path: `/api/mcp/${string}`;
	/** `ui://<namespace>/…` for this distribution's Views. */
	viewNamespace: string;
	access: 'anonymous' | 'owner';
	/** What every tool declares (`_meta.securitySchemes`). */
	securitySchemes: readonly SecurityScheme[];
	instructions: string;
}

/**
 * The owner's approval of one tool for the public Velociraptor distribution. Adding an entry is
 * the release decision: it needs the owner's word in conversation, quoted in `approval`.
 */
export interface Promotion {
	tool: string;
	/** ISO date of the approval. */
	approvedOn: string;
	/** Where and how the owner approved it (issue, quote). */
	approval: string;
}

/**
 * Tools prepared for public review: finite, read-only, stateless, over public content. The
 * Product Browser and the class lookup it needs. The reference experiences E1–E5
 * (`list_experiences`, `open_experience`, `act_on_experience`) stay in Lab: they are experiments,
 * not a stable public offering.
 */
export const PROMOTION_CANDIDATES: readonly string[] = [OPEN_PRODUCT_BROWSER, FIND_PRODUCT_CLASS];

/**
 * The public release ledger. Empty until the owner approves a promotion after v10r Lab
 * acceptance in ChatGPT (#62 step 7). Every entry must also be a candidate (tested).
 */
export const VELOCIRAPTOR_PROMOTIONS: readonly Promotion[] = [];

/** The legacy experiences MCP's contract, frozen when v10r Lab was split off. */
export const LEGACY_EXPERIENCES_TOOLS: readonly string[] = [
	OPEN_PRODUCT_BROWSER,
	FIND_PRODUCT_CLASS,
	LIST_EXPERIENCES,
	OPEN_EXPERIENCE,
	ACT_ON_EXPERIENCE,
];

const NOAUTH: readonly SecurityScheme[] = [{ type: 'noauth' }];

export const EXPERIENCES_MCP_INSTRUCTIONS =
	'Open, read-only access to v10r portable interactive experiences: six reference experiences (a static image, a form, a calculator, an interactive SVG, a WebGL scene and the 3D Product Browser). Call list_experiences to see them. open_experience shows one of the first five (hosts with MCP Apps render it interactively); open_product_browser shows the product browser. act_on_experience runs an action (set parameters, submit a form, open a class) on a state you pass and returns the next state. Every answer carries the website address that reconstructs the state — pass such an address back as `address` to continue from a page someone shared. No sign-in, nothing is stored between calls.';

export const DISTRIBUTIONS: Readonly<Record<DistributionId, McpDistribution>> = {
	'v10r-lab': {
		id: 'v10r-lab',
		serverName: 'v10r-lab',
		path: '/api/mcp/v10r-lab',
		viewNamespace: 'v10r-lab',
		access: 'owner',
		securitySchemes: [{ type: 'oauth2', scopes: [V10R_LAB_SCOPE] }],
		instructions: `v10r Lab: the private development distribution of Velociraptor's interactive experiences, for the owner. It serves every experience tool, including ones not released publicly. ${EXPERIENCES_MCP_INSTRUCTIONS.replace('No sign-in, nothing', 'Nothing')}`,
	},
	velociraptor: {
		id: 'velociraptor',
		serverName: 'velociraptor',
		path: '/api/mcp/velociraptor',
		viewNamespace: 'velociraptor',
		access: 'anonymous',
		securitySchemes: NOAUTH,
		instructions:
			'Velociraptor (v10r.dev): open, read-only interactive experiences from v10r.dev. open_product_browser shows the v10r.dev 3D Product Browser — an illustrative heat-pump product hierarchy as original 3D glyph models the person selects, unfolds, turns and zooms (hosts with MCP Apps render it in the conversation). find_product_class looks a class up by name. Every answer carries the v10r.dev address of the state; pass it back as `address` to continue. No sign-in, nothing is stored between calls.',
	},
	experiences: {
		id: 'experiences',
		serverName: 'v10r-experiences',
		path: '/api/mcp/experiences',
		viewNamespace: 'v10r-experiences',
		access: 'anonymous',
		securitySchemes: NOAUTH,
		instructions: EXPERIENCES_MCP_INSTRUCTIONS,
	},
};

/** The tool names a distribution serves. */
export function distributionToolNames(
	id: DistributionId,
	promotions: readonly Promotion[] = VELOCIRAPTOR_PROMOTIONS,
): readonly string[] {
	if (id === 'v10r-lab') return EXPERIENCES_TOOL_NAMES;
	if (id === 'experiences') return LEGACY_EXPERIENCES_TOOLS;
	const promoted = new Set(promotions.map((promotion) => promotion.tool));
	// Deny by default: a promotion of a non-candidate is ignored here and fails the test.
	return PROMOTION_CANDIDATES.filter((name) => promoted.has(name));
}

/** A View in a distribution's own `ui://` namespace; the document is unchanged. */
export function viewIn(view: AppView, namespace: string): AppView {
	return { ...view, uri: view.uri.replace(/^ui:\/\/[^/]+\//, `ui://${namespace}/`) };
}

const SHARED_VIEWS: readonly AppView[] = [PRODUCT_BROWSER_VIEW, EXPERIENCE_VIEW];

/**
 * The registry one distribution serves for one request; `origin` is the deployment it reached, so
 * links point back at it. `promotions` is a parameter only so tests can show a promoted state;
 * the routes always use the ledger.
 */
export function distributionRegistry(
	id: DistributionId,
	origin: string,
	promotions: readonly Promotion[] = VELOCIRAPTOR_PROMOTIONS,
): ToolRegistry {
	const distribution = DISTRIBUTIONS[id];
	const names = distributionToolNames(id, promotions);
	const tools = EXPERIENCE_TOOLS.filter((tool) => names.includes(tool.name));
	const views = SHARED_VIEWS.filter((view) => names.includes(view.tool)).map((view) =>
		viewIn(view, distribution.viewNamespace),
	);
	return {
		tools,
		views,
		annotations: Object.fromEntries(tools.map((tool) => [tool.name, READ_ONLY])),
		securitySchemes: distribution.securitySchemes,
		dispatch(name, args) {
			if (!names.includes(name)) {
				const guide = names.includes(LIST_EXPERIENCES) ? LIST_EXPERIENCES : OPEN_PRODUCT_BROWSER;
				return errorResult(`Unknown tool "${name}".`, 'unknown_tool', [
					{ tool: guide, why: `The tools here are ${names.join(', ')}.` },
				]);
			}
			return dispatchExperienceTool(name, args, origin);
		},
	};
}
