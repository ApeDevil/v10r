import { CRAWLER_CENSUS_TEAM_ID, CRAWLER_CENSUS_TOKEN, VERCEL_PROJECT_ID } from '$app/env/private';
import type { InsightsRead, InsightsScope } from './census-take';

const API_ORIGIN = 'https://api.vercel.com';
const QUERY_REASON = 'v10r/crawler-census';

export function insightsScope(): InsightsScope | null {
	if (!CRAWLER_CENSUS_TOKEN || !CRAWLER_CENSUS_TEAM_ID || !VERCEL_PROJECT_ID) return null;
	return { ownerId: CRAWLER_CENSUS_TEAM_ID, projectId: VERCEL_PROJECT_ID };
}

export const readInsights: InsightsRead = async (path, body, signal) => {
	const url = new URL(path, API_ORIGIN);
	url.searchParams.set('teamId', CRAWLER_CENSUS_TEAM_ID ?? '');
	const response = await fetch(url, {
		method: 'POST',
		signal,
		headers: {
			authorization: `Bearer ${CRAWLER_CENSUS_TOKEN ?? ''}`,
			'content-type': 'application/json',
			'x-vercel-observability-query-reason': QUERY_REASON,
		},
		body: JSON.stringify(body),
	});
	if (!response.ok) return { status: response.status, body: null };
	return { status: response.status, body: await response.json() };
};
