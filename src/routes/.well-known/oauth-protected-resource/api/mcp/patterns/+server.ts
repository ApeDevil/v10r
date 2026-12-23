import { PATTERN_READ_SERVICE, patternReadSurfaceEnabled } from '#lib/server/auth/protected-mcp-services.ts';
import { protectedResourceMetadata } from '#lib/server/auth/resource-access.ts';
import { MCP_PATTERNS_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	patternReadSurfaceEnabled(MCP_PATTERNS_SURFACE)
		? Response.json(protectedResourceMetadata(PATTERN_READ_SERVICE), {
				headers: { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' },
			})
		: Response.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
