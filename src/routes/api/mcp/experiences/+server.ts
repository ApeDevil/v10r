/**
 * The experiences MCP — `/api/mcp/experiences` (MCP Streamable HTTP): the legacy anonymous
 * distribution of the experience tools, kept for its existing users. It serves exactly the five
 * tools and two Views it served when v10r Lab was split off (`LEGACY_EXPERIENCES_TOOLS` in
 * `#lib/server/mcp/experiences/distributions.ts`) and never gains a Lab tool. Its successor for
 * the public is Velociraptor (`/api/mcp/velociraptor`); retiring this one is the owner's decision
 * (docs/blueprint/experiences/mcp-distributions.md).
 *
 * No authentication, by design: the tools read public, static content and change nothing.
 * Guarantees instead of a credential: the shared anonymous gate (per client, IPv6 by /64, and per
 * instance, in process memory), pure CPU per call, and the off switch `EXPERIENCES_SURFACE=off`
 * (404 before any work). Adapter: `distribution.adapter.ts`. Discovery: `./server-card`,
 * `/.well-known/ai-catalog.json`.
 */
import { distributionGet, distributionPost } from '#lib/server/mcp/experiences/distribution.adapter.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

export const GET: RequestHandler = () => distributionGet('experiences', EXPERIENCES_SURFACE);

export const POST: RequestHandler = ({ request, getClientAddress }) =>
	distributionPost('experiences', { request, getClientAddress, surfaceSwitch: EXPERIENCES_SURFACE });
