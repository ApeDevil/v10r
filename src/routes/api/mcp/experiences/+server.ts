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
 *  1. per-client limit (IPv6 by /64) and a per-instance ceiling, counted in process memory
 *     (`#lib/server/experiences/surface-limits.ts` says why not Upstash: no shared quota spent,
 *     no fail-open on a timeout);
 *  2. pure CPU per call: no database, no outbound request, no stored state, bounded arguments;
 *  3. an off switch: `EXPERIENCES_SURFACE=off` answers 404 before any work.
 *
 * GET → 405 (SSE is not supported). Discovery: `./server-card`, `/.well-known/ai-catalog.json`.
 */

import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { createMcpGate, experiencesSurfaceOn, rejectionTally } from '#lib/server/experiences/index.ts';
import { rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { createExperiencesObserver } from '#lib/server/mcp/experiences/telemetry.ts';
import { EXPERIENCES_MCP_INSTRUCTIONS, experiencesRegistry } from '#lib/server/mcp/experiences/tools.ts';
import { mcpMethodNotAllowed, respondToMcpPost } from '#lib/server/mcp/http.adapter.ts';
import { APP_VERSION } from '#lib/server/mcp/server-info.ts';
import type { McpServerIdentity } from '#mcp/tool-server.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

const gate = createMcpGate();
const rejections = rejectionTally();

function identity(): McpServerIdentity {
	return {
		name: 'v10r-experiences',
		version: APP_VERSION,
		instructions: EXPERIENCES_MCP_INSTRUCTIONS,
		meta: { app: APP_VERSION, surface: 'experiences', experiment: 'portable-interactive-experiences' },
		cacheScope: 'public',
	};
}

const withdrawn = () =>
	new Response(JSON.stringify({ error: { code: 'not_found', message: 'The experiences surface is switched off.' } }), {
		status: 404,
		headers: { 'Content-Type': 'application/json' },
	});

export const GET: RequestHandler = () =>
	experiencesSurfaceOn(EXPERIENCES_SURFACE) ? mcpMethodNotAllowed() : withdrawn();

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (!experiencesSurfaceOn(EXPERIENCES_SURFACE)) return withdrawn();
	const startedAt = performance.now();
	const ip = getClientAddress();
	const admitted = await gate.admit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!admitted.success) {
		rejections.note('mcp');
		return rateLimitResponse(admitted.reset);
	}
	const gateMs = Math.round(performance.now() - startedAt);

	const registry = experiencesRegistry(new URL(request.url).origin);
	return respondToMcpPost(request, registry, identity(), createExperiencesObserver(gateMs));
};
