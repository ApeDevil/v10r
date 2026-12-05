/**
 * `/.well-known/ai-catalog.json` — the domain-level AI Catalog (Agent-Card project draft) linking
 * the experiences MCP's Server Card. Static JSON from constants and the request origin.
 */

import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { aiCatalog } from '#lib/server/mcp/experiences/server-card.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

// Its only entry is the experiences server: with that surface off there is no catalog.
export const GET: RequestHandler = ({ url }) =>
	!experiencesSurfaceOn(EXPERIENCES_SURFACE)
		? new Response('Not found', { status: 404 })
		: new Response(JSON.stringify(aiCatalog(url.origin), null, '\t'), {
				headers: {
					'Content-Type': 'application/json; charset=utf-8',
					'Access-Control-Allow-Origin': '*',
					'Cache-Control': 'public, max-age=300, s-maxage=3600',
				},
			});
