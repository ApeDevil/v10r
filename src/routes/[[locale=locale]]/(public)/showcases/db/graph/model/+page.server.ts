import { fail } from '@sveltejs/kit';
import * as m from '#lib/paraglide/messages.js';
import { isAdmin } from '#lib/server/http/guards.ts';
import { getFullGraph, getLabelsWithCounts, getRelTypesWithCounts } from '#lib/server/showcases/graph/queries.ts';
import { readFilledGraph } from '#lib/server/showcases/graph/refill.ts';
import { reseedGraph } from '#lib/server/showcases/graph/seed.ts';
import { graphOutage } from '../outage';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const admin = isAdmin(locals.user);

	try {
		const [labels, relTypes, graphData] = await readFilledGraph(
			() => Promise.all([getLabelsWithCounts(), getRelTypesWithCounts(), getFullGraph()]),
			([, , graph]) => graph.nodes.length === 0,
		);

		return {
			title: 'Model - Graph - Showcases',
			labels,
			relTypes,
			graphData,
			isAdmin: admin,
			fillingNote: m.showcase_db_graph_filling(),
		};
	} catch {
		return {
			labels: [],
			relTypes: [],
			graphData: { nodes: [], edges: [], entityTypes: [], relationshipTypes: [] },
			isAdmin: admin,
			outage: graphOutage(),
		};
	}
};

export const actions: Actions = {
	reseed: async ({ locals }) => {
		// DETACH DELETE + re-CREATE of the demo graph — admin-only (it mutates the shared
		// Neo4j instance). Public visitors can view the model but not reseed it.
		if (!isAdmin(locals.user)) {
			return fail(403, { message: 'Reseeding is restricted to administrators.' });
		}
		try {
			await reseedGraph();
			return { success: true, message: 'Graph data reset to seed values.' };
		} catch {
			return fail(500, {
				message: 'Failed to reseed graph.',
			});
		}
	},
};

export const prerender = false;
