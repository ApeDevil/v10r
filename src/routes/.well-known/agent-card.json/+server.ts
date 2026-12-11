import { buildArchitectureReviewCard } from '#lib/server/a2a/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	Response.json(buildArchitectureReviewCard(url.origin), {
		headers: { 'Cache-Control': 'public, max-age=3600' },
	});
