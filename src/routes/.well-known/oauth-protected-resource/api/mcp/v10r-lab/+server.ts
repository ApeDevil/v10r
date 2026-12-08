/**
 * RFC 9728 Protected Resource Metadata for v10r Lab —
 * `/.well-known/oauth-protected-resource/api/mcp/v10r-lab`. Public: it names where to authorize,
 * and admits nothing by itself (the endpoint also requires the owner).
 */

import { V10R_LAB_SERVICE } from '#lib/server/auth/protected-mcp-services.ts';
import { protectedResourceMetadata } from '#lib/server/auth/resource-access.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	Response.json(protectedResourceMetadata(V10R_LAB_SERVICE), {
		headers: { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' },
	});
