import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';

export const PATTERN_LIBRARY_ENDPOINT = `${SITE_ORIGIN}/api/mcp/public`;

export const CONNECT_COMMAND = `claude mcp add --transport http v10r ${PATTERN_LIBRARY_ENDPOINT}`;

export const CODEX_SETTINGS = `[mcp_servers.v10r]\nurl = "${PATTERN_LIBRARY_ENDPOINT}"`;

export const VS_CODE_SETTINGS = JSON.stringify(
	{ mcpServers: { v10r: { type: 'http', url: PATTERN_LIBRARY_ENDPOINT } } },
	null,
	2,
);
