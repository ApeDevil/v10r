/**
 * `/.well-known/ai-catalog.json` — the domain-level AI Catalog (Agent-Card project draft) linking
 * the experiences MCP's Server Card. Static JSON from constants and the request origin.
 */
import { aiCatalog } from '#lib/server/mcp/experiences/server-card.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	new Response(JSON.stringify(aiCatalog(url.origin), null, '\t'), {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Access-Control-Allow-Origin': '*',
			'Cache-Control': 'public, max-age=300, s-maxage=3600',
		},
	});
