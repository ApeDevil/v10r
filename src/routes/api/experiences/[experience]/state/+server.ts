/**
 * `/api/experiences/<id>/state?<address query>` — one state of a portable experience as JSON:
 * the agent-readable twin of its page (the page's `<link rel="alternate">` points here). The
 * query is the page's own; the snapshot is the experience contract's, the same the MCP server and
 * the site tools answer. A parameter it cannot use is named in `issues`, and the state shown is
 * the one the page would fall back to.
 *
 * Bundled data only, no data access. CDN-cacheable; cache misses pass a per-instance read gate.
 * `EXPERIENCES_SURFACE=off` → 404.
 */
import { json } from '@sveltejs/kit';
import { addressOf, MAX_ADDRESS_LENGTH, stateQuery } from '#lib/experiences/experience-address.ts';
import { referenceExperience } from '#lib/experiences/reference-experiences.ts';
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { createReadGate, experiencesSurfaceOn, rejectionTally } from '#lib/server/experiences/index.ts';
import { rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { EXPERIENCES_SURFACE } from '$app/env/private';
import type { RequestHandler } from './$types';

const gate = createReadGate();
const rejections = rejectionTally();

const failure = (status: number, code: string, message: string) =>
	json({ error: { code, message } }, { status, headers: { 'Access-Control-Allow-Origin': '*' } });

export const GET: RequestHandler = async ({ params, url, getClientAddress }) => {
	if (!experiencesSurfaceOn(EXPERIENCES_SURFACE))
		return failure(404, 'not_found', 'The experiences surface is switched off.');
	const entry = referenceExperience(params.experience);
	if (!entry) return failure(404, 'not_found', `No portable experience "${params.experience.slice(0, 64)}".`);
	if (url.search.length > MAX_ADDRESS_LENGTH) return failure(414, 'too_long', 'The query is too long.');
	const ip = getClientAddress();
	const admitted = await gate.admit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!admitted.success) {
		rejections.note('state');
		return rateLimitResponse(admitted.reset);
	}

	const { contract } = entry;
	const reading = contract.addressing.fromParams(url.searchParams);
	if (reading.state === undefined) {
		return json(
			{
				error: { code: 'invalid_state', message: 'The query names no state of this experience.' },
				issues: reading.issues,
			},
			{ status: 400, headers: { 'Access-Control-Allow-Origin': '*' } },
		);
	}
	const state = reading.state;
	const query = stateQuery(contract, state);
	const snapshot = contract.snapshot(state);
	return json(
		{
			experience: {
				id: contract.id,
				code: entry.code,
				title: contract.title,
				summary: contract.summary,
				rendering: entry.rendering,
			},
			state,
			snapshot,
			description: contract.describe(snapshot),
			...(reading.issues.length > 0 ? { issues: reading.issues } : {}),
			address: addressOf(contract, state, url.origin),
			...(entry.picture ? { picture: `${url.origin}/api/experiences/${contract.id}/picture.svg${query}` } : {}),
			mcp: {
				endpoint: `${url.origin}/api/mcp/experiences`,
				tool: entry.view === 'product-browser' ? 'open_product_browser' : 'open_experience',
				arguments: { address: addressOf(contract, state, url.origin) },
			},
			actions: contract.actions.map(({ name, description, inputSchema, readOnly }) => ({
				name,
				description,
				inputSchema,
				readOnly,
			})),
		},
		{ headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300, s-maxage=86400' } },
	);
};
