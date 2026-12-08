/**
 * Velociraptor — `/api/mcp/velociraptor` (MCP Streamable HTTP): the public, anonymous distribution
 * of the experience tools. It serves only the tools the owner promoted (`VELOCIRAPTOR_PROMOTIONS`
 * in `#lib/server/mcp/experiences/distributions.ts`); with none promoted it answers 404
 * `not_released`. Same off switch and the same shared anonymous gate as the legacy experiences MCP,
 * so it adds no anonymous allowance. Adapter: `distribution.adapter.ts`.
 */
import { distributionGet, distributionPost } from '#lib/server/mcp/experiences/distribution.adapter.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

export const config = { runtime: 'nodejs22.x', maxDuration: 10 };

export const GET: RequestHandler = () => distributionGet('velociraptor', EXPERIENCES_SURFACE);

export const POST: RequestHandler = ({ request, getClientAddress }) =>
	distributionPost('velociraptor', { request, getClientAddress, surfaceSwitch: EXPERIENCES_SURFACE });
