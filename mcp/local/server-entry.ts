import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { QUERY_WORKFLOW } from '../../pattern-library/query.ts';
import { publicPatternRegistry } from '../../src/lib/server/mcp/patterns/tools.ts';
import { createToolServer, type McpServerIdentity } from '../tool-server.ts';

declare const V10R_LOCAL_RELEASE: { name: string; version: string; registryDigest: string };

const identity: McpServerIdentity = {
	name: V10R_LOCAL_RELEASE.name,
	version: V10R_LOCAL_RELEASE.version,
	instructions: `Offline, read-only copy of the v10r pattern library (registry snapshot ${V10R_LOCAL_RELEASE.registryDigest}). ${QUERY_WORKFLOW} get_file_excerpt reads only files cited by deep pattern cards, from the bundled snapshot. Nothing is fetched or mutated; answers are as fresh as this snapshot.`,
	cacheScope: 'public',
	meta: { snapshot: V10R_LOCAL_RELEASE.registryDigest, release: V10R_LOCAL_RELEASE.version },
};

const exit = () => process.exit(0);
process.on('SIGTERM', exit);
process.on('SIGINT', exit);
process.stdout.on('error', exit);
serveStdio(() => createToolServer(publicPatternRegistry, identity), {
	onerror: (error) => console.error(`[v10r-patterns-local] ${error.message}`),
});
console.error(
	`[v10r-patterns-local] ready (${publicPatternRegistry.tools.length} tools, snapshot ${V10R_LOCAL_RELEASE.registryDigest})`,
);
