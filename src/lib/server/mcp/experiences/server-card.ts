/**
 * Discovery documents for the experiences MCP, built from constants and the request origin.
 *
 * - **Server Card** (MCP extension `io.modelcontextprotocol/server-card`, SEP-2127, final
 *   2026-10): what the server is and where it listens, served at the recommended location
 *   `<endpoint>/server-card`. It deliberately lists no tools — the live `tools/list` is
 *   authoritative — and a client must not trust it for any security decision.
 * - **AI Catalog** (`/.well-known/ai-catalog.json`, the Agent-Card project's draft, pre-0.9): the
 *   domain-level index that links to the card. A draft format; offered because it costs one
 *   static document, and recorded as such.
 *
 * Neither makes the server appear in ChatGPT or Claude by itself: no host is documented to read
 * them (2026-12). They help registries, crawlers and agents that look.
 */
import { APP_VERSION } from '../server-info.ts';

export const EXPERIENCES_MCP_PATH = '/api/mcp/experiences';
export const EXPERIENCES_SERVER_NAME = 'dev.v10r/experiences';
export const SERVER_CARD_MEDIA_TYPE = 'application/mcp-server-card+json';
export const SERVER_CARD_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';

export function experiencesServerCard(origin: string) {
	const base = origin.replace(/\/$/, '');
	return {
		$schema: SERVER_CARD_SCHEMA,
		name: EXPERIENCES_SERVER_NAME,
		title: 'v10r portable experiences',
		description: 'Read-only MCP: six interactive v10r reference experiences, incl. the heat-pump 3D Product Browser.',
		version: APP_VERSION,
		websiteUrl: `${base}/showcases/experiences`,
		remotes: [
			{
				type: 'streamable-http',
				url: `${base}${EXPERIENCES_MCP_PATH}`,
				supportedProtocolVersions: ['2025-11-25', '2026-07-28'],
			},
		],
	};
}

export function aiCatalog(origin: string) {
	const base = origin.replace(/\/$/, '');
	return {
		entries: [
			{
				id: EXPERIENCES_SERVER_NAME,
				type: SERVER_CARD_MEDIA_TYPE,
				name: 'v10r portable experiences',
				description:
					'Read-only MCP: six interactive v10r reference experiences, incl. the heat-pump 3D Product Browser.',
				url: `${base}${EXPERIENCES_MCP_PATH}/server-card`,
			},
		],
	};
}
