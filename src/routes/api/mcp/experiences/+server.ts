/**
 * The experiences MCP — `/api/mcp/experiences` (MCP Streamable HTTP): an OPEN, read-only MCP server
 * for portable interactive experiences, experimental and isolated from every other v10r MCP.
 *
 * Its own identity (`v10r-experiences`), instructions, tool registry
 * (`#lib/server/mcp/experiences/tools.ts`), `ui://v10r-experiences/…` resources, rate limits and
 * telemetry tag; the same protocol infrastructure as the others (`respondToMcpPost`, the official
 * SDK, its DNS-rebinding and JSON-RPC envelope checks).
 *
 * No authentication, by design: the tools read public, static content and change nothing, so
 * there is nothing a credential would protect, and a host can use it without an account.
 * Guarantees instead of a credential:
 *  1. per-IP limit (IPv6 by /64) — 60 requests a minute;
 *  2. surface ceiling — 600 requests a minute across everyone, so many addresses cannot add up
 *     to unbounded function time;
 *  3. pure CPU per call: no database, no outbound request, no stored state, bounded arguments.
 *
 * GET → 405 (SSE is not supported). Discovery: `./server-card`, `/.well-known/ai-catalog.json`.
 */
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { createExperiencesObserver } from '#lib/server/mcp/experiences/telemetry.ts';
import { EXPERIENCES_MCP_INSTRUCTIONS, experiencesRegistry } from '#lib/server/mcp/experiences/tools.ts';
import { mcpMethodNotAllowed, respondToMcpPost } from '#lib/server/mcp/http.adapter.ts';
import { APP_VERSION } from '#lib/server/mcp/server-info.ts';
import type { McpServerIdentity } from '#mcp/tool-server.ts';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

const perAddress = createLimiter('mcp-experiences-ip', 60, '1 m');
const everyone = createLimiter('mcp-experiences-all', 600, '1 m');

function identity(): McpServerIdentity {
	return {
		name: 'v10r-experiences',
		version: APP_VERSION,
		instructions: EXPERIENCES_MCP_INSTRUCTIONS,
		meta: { app: APP_VERSION, surface: 'experiences', experiment: 'portable-interactive-experiences' },
		cacheScope: 'public',
	};
}

export const GET: RequestHandler = () => mcpMethodNotAllowed();

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	const startedAt = performance.now();
	const ip = getClientAddress();
	const entry = await perAddress.limit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!entry.success) return rateLimitResponse(entry.reset);
	const surface = await everyone.limit('all');
	if (!surface.success) return rateLimitResponse(surface.reset);
	const gateMs = Math.round(performance.now() - startedAt);

	const registry = experiencesRegistry(new URL(request.url).origin);
	return respondToMcpPost(request, registry, identity(), createExperiencesObserver(gateMs));
};
