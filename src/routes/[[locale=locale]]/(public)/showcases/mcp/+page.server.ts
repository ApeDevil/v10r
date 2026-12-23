/**
 * Server-only reader of the registry (through `#lib/server/patterns/registry`, whose
 * static JSON imports Vite inlines at build time: a runtime fs read would not survive
 * Vercel's function bundling). It must stay in a server module: importing it from anything
 * client-bundled makes the browser fetch /pattern-library/registry.json as a dev
 * module, which Vite's fs.allow rejects with a 403 (SSR renders fine, the
 * browser 500s). The page receives only the projected data it renders.
 */

import { REGISTRY as registry } from '#lib/server/patterns/registry.ts';
import { computeStats, toDagData } from '#lib/showcases/mcp/registry-viz.ts';
import { adoptionTargets } from '#patterns/schema.ts';
import type { PageServerLoad } from './$types';
import { connectCopy } from './connect-copy.ts';

// Deep cards first (they carry the DAG), light index rows after — both in
// registry (= category) order within their tier. Sorted server-side so the
// table is deterministic without client work.
const rows = [...registry.patterns]
	.sort((a, b) => (a.tier === b.tier ? 0 : a.tier === 'deep' ? -1 : 1))
	.map((p) => ({ id: p.id, tier: p.tier, category: p.category, adopts: adoptionTargets(p).map((edge) => edge.id) }));

export const load: PageServerLoad = ({ locals }) => {
	return {
		connect: connectCopy(locals.locale),
		title: 'Pattern MCP - Showcases',
		stats: computeStats(registry),
		dag: toDagData(registry),
		patterns: rows,
	};
};
