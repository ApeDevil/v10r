/**
 * v10r Lab — `/api/mcp/v10r-lab` (MCP Streamable HTTP): the private development distribution of
 * the experience tools, for the site owner. Every experience tool, including ones not released
 * publicly (`#lib/server/mcp/experiences/distributions.ts`).
 *
 * Every POST passes, in this order, before the SDK parses a body or a tool list is built:
 *  1. per-address entry limit — in process memory, so a scanner spends no shared Upstash quota,
 *     and in front of the token check, so a failed credential is throttled too;
 *  2. resource access — `verifyResourceAccess`: the OAuth protected resource `V10R_LAB_SERVICE`
 *     (audience = this URL, scope `mcp:lab:use`, signature, expiry, per-request liveness). A
 *     token minted for MCP 3D fails the audience check;
 *  3. owner — the token's user must be in `ADMIN_USER_ID`; anyone else gets 403.
 *
 * GET → 405 (no SSE), with no auth and no metadata. Discovery for hosts:
 * `/.well-known/oauth-protected-resource/api/mcp/v10r-lab`. Lab is never listed in a public
 * catalog. Decision record: docs/blueprint/experiences/mcp-distributions.md.
 */
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { isAdminUserId } from '#lib/server/auth/admin-ids.ts';
import { V10R_LAB_SERVICE } from '#lib/server/auth/protected-mcp-services.ts';
import { verifyResourceAccess } from '#lib/server/auth/resource-access.ts';
import { createLocalLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { serveDistribution } from '#lib/server/mcp/experiences/distribution.adapter.ts';
import { mcpMethodNotAllowed } from '#lib/server/mcp/http.adapter.ts';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

const entry = createLocalLimiter(60, '1 m');

export const GET: RequestHandler = () => mcpMethodNotAllowed();

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const startedAt = performance.now();
	const ip = getClientAddress();
	const admitted = await entry.limit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!admitted.success) return rateLimitResponse(admitted.reset);

	const access = await verifyResourceAccess(request, V10R_LAB_SERVICE);
	if (!access.ok) return access.response;
	if (!isAdminUserId(access.caller.userId)) {
		return Response.json(
			{ error: 'forbidden', error_description: 'v10r Lab is restricted to the site owner.' },
			{ status: 403, headers: { 'Cache-Control': 'no-store' } },
		);
	}
	return serveDistribution('v10r-lab', request, Math.round(performance.now() - startedAt));
};
