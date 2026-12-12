import { sql } from 'drizzle-orm';
import type { MeasureInputs } from '#lib/server/db/analytics/types.ts';
import { db } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';

type MeasureRow = {
	rendered_requests: number | null;
	rendered_through: string | null;
	confirmed_pv: number;
	confirmed_visitors: number;
	confirmed_sessions: number;
	consented_pv: number;
	consented_visitors: number;
	consented_sessions: number;
	consented_unconfirmed_pv: number;
	operator_pv: number;
	vital_samples: number;
	bot_hits: number | null;
	bot_through: string | null;
};

export async function getMeasureInputs(from: string): Promise<MeasureInputs> {
	const start = sql`(${from}::timestamp AT TIME ZONE 'UTC')`;
	const audience = sql`e.event_type = 'pageview' AND e.debug_owner_id IS NULL AND s.debug_owner_id IS NULL`;
	const confirmed = sql`${audience} AND s.human_confirmed_at IS NOT NULL`;
	const consented = sql`${confirmed} AND s.consent_tier = 'analytics'`;

	const result = await db.execute<MeasureRow>(sql`
		WITH lane AS (
			SELECT
				count(*) FILTER (WHERE ${confirmed})::int AS confirmed_pv,
				count(DISTINCT e.visitor_id) FILTER (WHERE ${confirmed})::int AS confirmed_visitors,
				count(*) FILTER (WHERE ${consented})::int AS consented_pv,
				count(DISTINCT e.visitor_id) FILTER (WHERE ${consented})::int AS consented_visitors,
				count(*) FILTER (
					WHERE ${audience} AND s.human_confirmed_at IS NULL AND s.consent_tier = 'analytics')::int
					AS consented_unconfirmed_pv,
				count(*) FILTER (
					WHERE e.event_type = 'pageview' AND (e.debug_owner_id IS NOT NULL OR s.debug_owner_id IS NOT NULL))::int
					AS operator_pv,
				count(*) FILTER (
					WHERE e.event_type = 'timing' AND e.debug_owner_id IS NULL AND e.metadata->>'metric' IS NOT NULL)::int
					AS vital_samples
			FROM analytics.events e
			JOIN analytics.sessions s ON s.id = e.session_id
			WHERE e.timestamp >= ${start} AND e.event_type IN ('pageview', 'timing')
		),
		started AS (
			SELECT
				count(*) FILTER (WHERE human_confirmed_at IS NOT NULL)::int AS confirmed_sessions,
				count(*) FILTER (WHERE human_confirmed_at IS NOT NULL AND consent_tier = 'analytics')::int
					AS consented_sessions
			FROM analytics.sessions
			WHERE started_at >= ${start} AND debug_owner_id IS NULL
		)
		SELECT
			lane.*,
			started.*,
			(SELECT sum(requests)::int FROM analytics.page_request_counts WHERE day >= ${from}::date) AS rendered_requests,
			(SELECT max(day)::text FROM analytics.page_request_counts) AS rendered_through,
			(SELECT sum(hits)::int FROM analytics.bot_hits WHERE timestamp >= ${start}) AS bot_hits,
			(SELECT (max(timestamp) AT TIME ZONE 'UTC')::date::text FROM analytics.bot_hits) AS bot_through
		FROM lane, started
	`);

	const row = rowsOf<MeasureRow>(result)[0];
	return {
		from,
		renderedRequests: Number(row?.rendered_requests ?? 0),
		renderedRequestsThrough: row?.rendered_through ?? null,
		confirmedPageviews: Number(row?.confirmed_pv ?? 0),
		confirmedVisitors: Number(row?.confirmed_visitors ?? 0),
		confirmedSessions: Number(row?.confirmed_sessions ?? 0),
		consentedPageviews: Number(row?.consented_pv ?? 0),
		consentedVisitors: Number(row?.consented_visitors ?? 0),
		consentedSessions: Number(row?.consented_sessions ?? 0),
		consentedUnconfirmedPageviews: Number(row?.consented_unconfirmed_pv ?? 0),
		operatorPageviews: Number(row?.operator_pv ?? 0),
		vitalSamples: Number(row?.vital_samples ?? 0),
		declaredBotHits: Number(row?.bot_hits ?? 0),
		declaredBotHitsThrough: row?.bot_through ?? null,
	};
}
