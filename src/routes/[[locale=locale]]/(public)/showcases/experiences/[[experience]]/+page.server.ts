import { error } from '@sveltejs/kit';
import { addressOf, stateQuery } from '#lib/experiences/experience-address.ts';
import {
	EXPERIMENT_ROUNDS,
	experimentSetting,
	ROUND_CONFIGURATIONS,
	ROUND_COOKIE,
	ROUND_PARAM,
} from '#lib/experiences/experiment-rounds.ts';
import type { ParameterExperience } from '#lib/experiences/parameter-experience.ts';
import { REFERENCE_EXPERIENCES, referenceExperience } from '#lib/experiences/reference-experiences.ts';
import { experiencesSurfaceOn } from '#lib/server/experiences/index.ts';
import { distributionRegistry } from '#lib/server/mcp/experiences/distributions.ts';
import { EXPERIENCES_MCP_PATH } from '#lib/server/mcp/experiences/server-card.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';

/**
 * One route for the laboratory and the five parameter experiences (E1–E5), so the experiment adds
 * one entry, not six, to the route table every page of the site downloads.
 *
 * - Without a segment: the laboratory — every reference experience with its exposures, the
 *   experimental rounds to pin, and what a tester needs to run them, all derived from the
 *   contracts and the round table.
 * - With one: that experience, its address read leniently — a value that cannot be used falls
 *   back and is named — so a mistyped or tampered link still opens it and says what was wrong.
 *
 * Every view carries the experimental round this request renders under (`?round=`, else the
 * session cookie, else the default).
 */
export const load = ({ params, url, cookies }) => {
	const experiment = experimentSetting(
		{ address: url.searchParams.get(ROUND_PARAM), session: cookies.get(ROUND_COOKIE) },
		experiencesSurfaceOn(EXPERIENCES_SURFACE),
	);
	if (params.experience === undefined) return { experiment, view: 'lab' as const, lab: laboratory(url.origin) };
	const entry = referenceExperience(params.experience);
	if (!entry || entry.view !== 'experience') error(404, 'No such experience');
	const contract = entry.contract as ParameterExperience<unknown>;
	const reading = contract.addressing.fromParams(url.searchParams);
	return {
		experiment,
		view: 'experience' as const,
		id: contract.id,
		initial: reading.state ?? contract.initialState,
		addressIssues: reading.issues,
	};
};

function laboratory(origin: string) {
	const endpoint = `${origin}${EXPERIENCES_MCP_PATH}`;
	return {
		experiences: REFERENCE_EXPERIENCES.map((entry) => {
			const { contract } = entry;
			const state = contract.initialState;
			const query = stateQuery(contract, state);
			return {
				code: entry.code,
				id: contract.id,
				title: contract.title,
				demonstrates: entry.demonstrates,
				rendering: entry.rendering,
				view: entry.view,
				actions: contract.actions.map((action: { name: string }) => action.name),
				page: contract.addressing.path,
				address: addressOf(contract, state, origin),
				state: `/api/experiences/${contract.id}/state${query}`,
				picture: entry.picture ? `/api/experiences/${contract.id}/picture.svg${query}` : undefined,
			};
		}),
		rounds: EXPERIMENT_ROUNDS.map((round) => ROUND_CONFIGURATIONS[round]),
		endpoint,
		serverCard: `${endpoint}/server-card`,
		aiCatalog: `${origin}/.well-known/ai-catalog.json`,
		tools: distributionRegistry('experiences', origin).tools.map(({ name, description }) => ({ name, description })),
	};
}

export const prerender = false;
