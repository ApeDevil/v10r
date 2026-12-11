/**
 * Agent Skills discovery index (schema 0.2.0).
 * `npx skills add https://<origin>` reads it, downloads each archive and verifies its digest.
 */
import { servedAgentSkillDiscovery } from '#lib/server/patterns/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	Response.json(servedAgentSkillDiscovery().index, {
		headers: { 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' },
	});
