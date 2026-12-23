import { PATTERN_READ_SERVICE, patternReadSurfaceEnabled } from '#lib/server/auth/protected-mcp-services.ts';
import { verifyResourceAccess } from '#lib/server/auth/resource-access.ts';
import { defaultAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { mcpMethodNotAllowed } from '#lib/server/mcp/http.adapter.ts';
import { createPatternReadEndpoint } from '#lib/server/mcp/pattern-read/pattern-read.adapter.ts';
import { MCP_PATTERNS_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

const enabled = patternReadSurfaceEnabled(MCP_PATTERNS_SURFACE);

const endpoint = createPatternReadEndpoint({
	enabled,
	verifyAccess: (request) => verifyResourceAccess(request, PATTERN_READ_SERVICE),
	ledger: enabled ? defaultAllowanceLedger() : null,
});

export const GET: RequestHandler = () =>
	enabled ? mcpMethodNotAllowed() : Response.json({ error: 'not_found' }, { status: 404 });

export const POST: RequestHandler = ({ request, getClientAddress }) => endpoint(request, getClientAddress());
