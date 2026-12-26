import { verifyConnection } from '#lib/server/showcases/graph/queries.ts';
import { readFilledGraph } from '#lib/server/showcases/graph/refill.ts';
import { graphOutage } from '../outage';
import type { Actions, PageServerLoad } from './$types';

async function measureConnection() {
	let start = performance.now();

	try {
		const info = await readFilledGraph(
			() => {
				start = performance.now();
				return verifyConnection();
			},
			({ nodeCount }) => nodeCount === 0,
		);
		const latencyMs = Math.round((performance.now() - start) * 100) / 100;

		return {
			title: 'Connection - Graph - Showcases',
			connected: true,
			latencyMs,
			neo4jVersion: info.neo4jVersion,
			edition: info.edition,
			nodeCount: info.nodeCount,
			relCount: info.relCount,
			labelCount: info.labelCount,
			relTypeCount: info.relTypeCount,
			measuredAt: new Date().toISOString(),
		};
	} catch {
		const latencyMs = Math.round((performance.now() - start) * 100) / 100;

		return {
			connected: false,
			latencyMs,
			outage: graphOutage(),
			neo4jVersion: null,
			edition: null,
			nodeCount: null,
			relCount: null,
			labelCount: null,
			relTypeCount: null,
			measuredAt: new Date().toISOString(),
		};
	}
}

export const load: PageServerLoad = async () => {
	return measureConnection();
};

export const actions: Actions = {
	retest: async () => {
		return measureConnection();
	},
};

export const prerender = false;
