/**
 * The experiences MCP's Server Card (SEP-2127) at the recommended `<endpoint>/server-card`.
 * Static JSON from constants and the request origin; no data access.
 */
import { experiencesServerCard, SERVER_CARD_MEDIA_TYPE } from '#lib/server/mcp/experiences/server-card.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	new Response(JSON.stringify(experiencesServerCard(url.origin), null, '\t'), {
		headers: {
			'Content-Type': `${SERVER_CARD_MEDIA_TYPE}; charset=utf-8`,
			'Access-Control-Allow-Origin': '*',
			'Cache-Control': 'public, max-age=300, s-maxage=3600',
		},
	});
