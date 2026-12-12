import * as m from '#lib/paraglide/messages.js';
import type { AnalyticsMeasure, MeasureComparison, MeasureState } from '#lib/server/analytics/index.ts';

const MEASURE_COPY: Record<string, { label: () => string; note: () => string }> = {
	'rendered-requests': { label: m.admin_measures_rendered_requests, note: m.admin_measures_rendered_requests_note },
	'confirmed-pageviews': { label: m.admin_measures_confirmed_pageviews, note: m.admin_measures_confirmed_note },
	'confirmed-visitors': { label: m.admin_measures_confirmed_visitors, note: m.admin_measures_visitor_window_note },
	'confirmed-sessions': { label: m.admin_measures_confirmed_sessions, note: m.admin_measures_sessions_note },
	'consented-pageviews': { label: m.admin_measures_consented_pageviews, note: m.admin_measures_consented_note },
	'consented-visitors': { label: m.admin_measures_consented_visitors, note: m.admin_measures_consented_note },
	'consented-sessions': { label: m.admin_measures_consented_sessions, note: m.admin_measures_sessions_note },
	'vercel-pageviews': { label: m.admin_measures_vercel_pageviews, note: m.admin_measures_vercel_note },
	'vercel-visitors': { label: m.admin_measures_vercel_visitors, note: m.admin_measures_vercel_visitors_note },
	'operator-pageviews': { label: m.admin_measures_operator_pageviews, note: m.admin_measures_operator_note },
	'consented-unconfirmed-pageviews': {
		label: m.admin_measures_consented_unconfirmed,
		note: m.admin_measures_consented_unconfirmed_note,
	},
	'unconsented-unconfirmed-pageviews': {
		label: m.admin_measures_unconsented_unconfirmed,
		note: m.admin_measures_unconsented_unconfirmed_note,
	},
	'file-views-without-script': { label: m.admin_measures_file_without_script, note: m.admin_measures_static_note },
	'declared-bot-hits': { label: m.admin_measures_declared_bots, note: m.admin_measures_declared_bots_note },
	'crawler-fetches-of-files': {
		label: m.admin_measures_crawlers_on_files,
		note: m.admin_measures_crawlers_on_files_note,
	},
	'origin-usage': { label: m.admin_measures_origin_usage, note: m.admin_measures_origin_usage_note },
	'vital-samples': { label: m.admin_measures_vital_samples, note: m.admin_measures_vital_samples_note },
};

const KIND_TITLE: Record<AnalyticsMeasure['kind'], () => string> = {
	requests: m.admin_measures_kind_requests,
	audience: m.admin_measures_kind_audience,
	unknown: m.admin_measures_kind_unknown,
	machines: m.admin_measures_kind_machines,
	resources: m.admin_measures_kind_resources,
	experience: m.admin_measures_kind_experience,
};

const STATE_TEXT: Record<Exclude<MeasureState, 'measured'>, () => string> = {
	unknown: m.admin_measures_state_unknown,
	'not-collected': m.admin_measures_state_not_collected,
	'not-imported': m.admin_measures_state_not_imported,
};

const SHARE_LABEL: Record<string, () => string> = {
	'consent-coverage': m.admin_measures_share_consent_coverage,
	'consented-pageviews-share': m.admin_measures_share_consented_pageviews,
};

export interface MeasureRowCopy {
	id: string;
	label: string;
	note: string;
	value: number | null;
	absence: string | null;
	through: string | null;
	stale: string | null;
}

export interface MeasureComparisonCopy {
	title: string;
	description: string;
	error: string | null;
	window: string;
	groups: { kind: AnalyticsMeasure['kind']; title: string; rows: MeasureRowCopy[] }[];
	shares: { id: string; label: string; share: number | null }[];
	notes: string[];
}

export function describeMeasureComparison(comparison: MeasureComparison): MeasureComparisonCopy {
	const kinds = [...new Set(comparison.measures.map((measure) => measure.kind))];
	return {
		title: m.admin_measures_title(),
		description: m.admin_measures_description(),
		error: null,
		window: m.admin_measures_window({ from: comparison.window.from, to: comparison.window.to }),
		groups: kinds.map((kind) => ({
			kind,
			title: KIND_TITLE[kind](),
			rows: comparison.measures
				.filter((measure) => measure.kind === kind)
				.map((measure) => ({
					id: measure.id,
					label: MEASURE_COPY[measure.id]?.label() ?? measure.id,
					note: MEASURE_COPY[measure.id]?.note() ?? '',
					value: measure.value,
					absence: measure.state === 'measured' ? null : STATE_TEXT[measure.state](),
					through: measure.through ? m.admin_measures_through({ date: measure.through }) : null,
					stale: measure.stale ? m.admin_measures_stale() : null,
				})),
		})),
		shares: comparison.shares.map((share) => ({
			id: share.id,
			label: SHARE_LABEL[share.id]?.() ?? share.id,
			share: share.share,
		})),
		notes: [
			m.admin_measures_note_scope(),
			m.admin_measures_note_blocking(),
			m.admin_measures_note_static(),
			m.admin_measures_note_duplicates(),
			m.admin_measures_note_gaps(),
		],
	};
}

export function unreadableMeasureComparison(): MeasureComparisonCopy {
	return {
		title: m.admin_measures_title(),
		description: m.admin_measures_description(),
		error: m.admin_measures_error(),
		window: '',
		groups: [],
		shares: [],
		notes: [],
	};
}
