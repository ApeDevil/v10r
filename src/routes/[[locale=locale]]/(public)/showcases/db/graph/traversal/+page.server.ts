import { fail } from '@sveltejs/kit';
import { Neo4jError } from '#lib/server/graph/errors.ts';
import { cypher } from '#lib/server/graph/index.ts';
import { commandFields } from '#lib/server/http/command-form.ts';
import { isAdmin } from '#lib/server/http/guards.ts';
import {
	findDemoShortestPath,
	getAllNodes,
	getNodeWithConnections,
	getRecommendations,
} from '#lib/server/showcases/graph/queries.ts';
import { readFilledGraph } from '#lib/server/showcases/graph/refill.ts';
import { graphOutage } from '../outage';
import type { Actions, PageServerLoad } from './$types';

const WRITE_PATTERN = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|CALL\s+\{)\b/i;

export const load: PageServerLoad = async ({ locals }) => {
	// The Cypher REPL runs arbitrary read queries against a Neo4j instance shared with
	// per-user retrieval data, so it can't be safely label-constrained — it's admin-only.
	// Every other query on this page is label-scoped to the demo graph (see queries.ts).
	const admin = isAdmin(locals.user);
	try {
		const nodes = await readFilledGraph(getAllNodes, (all) => all.length === 0);
		return { title: 'Traversal - Graph - Showcases', nodes, isAdmin: admin };
	} catch {
		return {
			nodes: [],
			isAdmin: admin,
			outage: graphOutage(),
		};
	}
};

/** A free-text field: absent or a file reads as empty, never as a cast `null`. */
function formText(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

export const actions: Actions = {
	browse: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['elementId']);
		if (!command.ok) return fail(400, { message: 'No node selected.' });
		const { elementId } = command.fields;

		try {
			const node = await getNodeWithConnections(elementId);
			if (!node) return fail(404, { message: 'Node not found.' });
			return { success: true, browseResult: node };
		} catch {
			return fail(500, { message: 'Browse failed.' });
		}
	},

	shortestPath: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['fromId', 'toId']);
		if (!command.ok) return fail(400, { message: 'Select both nodes.' });
		const { fromId, toId } = command.fields;
		if (fromId === toId) return fail(400, { message: 'Select two different nodes.' });

		try {
			const path = await findDemoShortestPath(fromId, toId);
			if (path.length === 0)
				return { success: true, pathResult: [], pathMessage: 'No path found between these nodes.' };
			return { success: true, pathResult: path };
		} catch {
			return fail(500, { message: 'Path query failed.' });
		}
	},

	recommend: async ({ request }) => {
		const formData = await request.formData();
		const command = commandFields(formData, ['nodeId']);
		if (!command.ok) return fail(400, { message: 'No node selected.' });
		const { nodeId } = command.fields;

		try {
			const recommendations = await getRecommendations(nodeId);
			return { success: true, recommendations };
		} catch {
			return fail(500, { message: 'Recommendation query failed.' });
		}
	},

	repl: async ({ request, locals }) => {
		// Arbitrary Cypher can read any label, incl. per-user retrieval :Entity/:Chunk nodes on
		// this shared instance — admin-only, enforced server-side (not just UI-hidden).
		if (!isAdmin(locals.user)) {
			return fail(403, { message: 'The Cypher REPL is restricted to administrators.' });
		}

		const formData = await request.formData();
		const query = formText(formData, 'query').trim();
		if (!query) return fail(400, { message: 'Enter a Cypher query.' });

		if (WRITE_PATTERN.test(query)) {
			return fail(400, {
				message: 'Write operations are not allowed in the REPL. Use read-only queries (MATCH, RETURN, etc.).',
			});
		}

		try {
			const rows = await cypher(query, undefined, { timeoutMs: 10_000 });
			const columns = rows.length > 0 ? Object.keys(rows[0] as Record<string, unknown>) : [];
			return { success: true, replResult: { columns, rows: rows as Record<string, unknown>[] } };
		} catch (err) {
			if (err instanceof Neo4jError) {
				return fail(400, { message: err.message });
			}
			return fail(500, { message: 'Query failed.' });
		}
	},
};

export const prerender = false;
