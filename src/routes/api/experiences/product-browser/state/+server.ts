/**
 * `/api/experiences/product-browser/state?class=<id>` — one product-browser state as JSON: the
 * agent-readable twin of the website page (`<link rel="alternate">` points here). The snapshot
 * is the experience contract's, the same one the MCP server and the WebMCP site tools answer.
 * Static data from the bundled taxonomy; no data access. CDN-cacheable.
 */
import { json } from '@sveltejs/kit';
import { addressOf } from '#lib/experiences/experience-address.ts';
import { PRODUCT_BROWSER_EXPERIENCE } from '#lib/experiences/product-browser-experience.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
	const state = PRODUCT_BROWSER_EXPERIENCE.parseState({ classId: url.searchParams.get('class') ?? '' });
	if (!state) return json({ error: { code: 'not_found', message: 'No such product class.' } }, { status: 404 });
	const snapshot = PRODUCT_BROWSER_EXPERIENCE.snapshot(state);
	const query = state.classId === '' ? '' : `?class=${encodeURIComponent(state.classId)}`;
	return json(
		{
			experience: {
				id: PRODUCT_BROWSER_EXPERIENCE.id,
				title: PRODUCT_BROWSER_EXPERIENCE.title,
				summary: PRODUCT_BROWSER_EXPERIENCE.summary,
			},
			snapshot,
			address: addressOf(state, url.origin),
			picture: `${url.origin}/api/experiences/product-browser/picture.svg${query}`,
			mcp: {
				endpoint: `${url.origin}/api/mcp/experiences`,
				tool: 'open_product_browser',
				arguments: { classId: state.classId },
			},
			actions: PRODUCT_BROWSER_EXPERIENCE.actions.map(({ name, description, inputSchema, readOnly }) => ({
				name,
				description,
				inputSchema,
				readOnly,
			})),
		},
		{ headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300, s-maxage=86400' } },
	);
};
