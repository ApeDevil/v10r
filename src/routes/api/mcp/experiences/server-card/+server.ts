/**
 * The experiences MCP's Server Card (SEP-2127) at the recommended `<endpoint>/server-card`.
 * Static JSON from constants and the request origin; no data access.
 */

import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { experiencesServerCard, SERVER_CARD_MEDIA_TYPE } from '#lib/server/mcp/experiences/server-card.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	!experiencesSurfaceOn(EXPERIENCES_SURFACE)
		? new Response('Not found', { status: 404 })
		: new Response(JSON.stringify(experiencesServerCard(url.origin), null, '\t'), {
				headers: {
					'Content-Type': `${SERVER_CARD_MEDIA_TYPE}; charset=utf-8`,
					'Access-Control-Allow-Origin': '*',
					'Cache-Control': 'public, max-age=300, s-maxage=3600',
				},
			});
