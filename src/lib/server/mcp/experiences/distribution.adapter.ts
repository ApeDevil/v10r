/**
 * The HTTP adapter of the experience-tool distributions (`distributions.ts`): what each endpoint
 * runs before the shared MCP transport (`respondToMcpPost`).
 *
 * - **Anonymous** (Velociraptor, legacy experiences): the operator's off switch
 *   (`EXPERIENCES_SURFACE`), then one in-process gate shared by every anonymous distribution
 *   (`anonymousMcpGate`), then pure CPU. No database, no outbound request, no stored state.
 *   Velociraptor with no promoted tool answers 404 `not_released` before any work.
 * - **Owner** (v10r Lab): its route proves the caller first (entry limit, OAuth resource gate,
 *   owner check) and only then calls `serveDistribution`. The access code stays in the route, so
 *   the anonymous endpoints never load the authorization server. The off switch does not apply:
 *   Lab is how the owner works while the public surface is off.
 *
 * GET is 405 on every distribution (no SSE), with no auth and no metadata.
 */
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { anonymousMcpGate, experiencesSurfaceOn, rejectionTally } from '#lib/server/experiences/index.ts';
import { rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import type { McpServerIdentity } from '#mcp/tool-server.ts';
import { mcpMethodNotAllowed, respondToMcpPost } from '../http.adapter.ts';
import { APP_VERSION } from '../server-info.ts';
import { DISTRIBUTIONS, type DistributionId, distributionRegistry, distributionToolNames } from './distributions.ts';
import { createExperiencesObserver } from './telemetry.ts';

export interface DistributionRequest {
	request: Request;
	getClientAddress(): string;
	/** `EXPERIENCES_SURFACE`, read by the route from its environment. */
	surfaceSwitch: string | undefined;
}

const rejections = rejectionTally();

function identity(id: DistributionId): McpServerIdentity {
	const distribution = DISTRIBUTIONS[id];
	return {
		name: distribution.serverName,
		version: APP_VERSION,
		instructions: distribution.instructions,
		meta: { app: APP_VERSION, surface: id, experiment: 'portable-interactive-experiences' },
		// Behind a credential nothing may be shared across callers by a cache.
		cacheScope: distribution.access === 'owner' ? 'private' : 'public',
	};
}

function notFound(code: string, message: string): Response {
	return new Response(JSON.stringify({ error: { code, message } }), {
		status: 404,
		headers: { 'Content-Type': 'application/json' },
	});
}

const withdrawn = () => notFound('not_found', 'The experiences surface is switched off.');
const unreleased = () => notFound('not_released', 'No Velociraptor capability is released yet.');

type AnonymousDistributionId = Exclude<DistributionId, 'v10r-lab'>;

/** Whether an anonymous endpoint is served at all. */
function available(id: AnonymousDistributionId, surfaceSwitch: string | undefined): Response | null {
	if (!experiencesSurfaceOn(surfaceSwitch)) return withdrawn();
	if (distributionToolNames(id).length === 0) return unreleased();
	return null;
}

export function distributionGet(id: AnonymousDistributionId, surfaceSwitch: string | undefined): Response {
	return available(id, surfaceSwitch) ?? mcpMethodNotAllowed();
}

/** The anonymous distributions: switch, release state, shared gate, then the tools. */
export async function distributionPost(id: AnonymousDistributionId, event: DistributionRequest): Promise<Response> {
	const closed = available(id, event.surfaceSwitch);
	if (closed) return closed;
	const startedAt = performance.now();
	const ip = event.getClientAddress();
	const admitted = await anonymousMcpGate.admit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!admitted.success) {
		rejections.note('mcp');
		return rateLimitResponse(admitted.reset);
	}
	return serveDistribution(id, event.request, Math.round(performance.now() - startedAt));
}

/** Serve one distribution's tools. For Lab, only after its route proved the owner. */
export function serveDistribution(id: DistributionId, request: Request, gateMs: number): Promise<Response> {
	const registry = distributionRegistry(id, new URL(request.url).origin);
	return respondToMcpPost(request, registry, identity(id), createExperiencesObserver(gateMs, console.info, id));
}
