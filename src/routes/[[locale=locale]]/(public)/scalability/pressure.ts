/**
 * The section on resource pressure, resolved in the build: levels and shares from
 * `SITE_PRESSURE_POLICY`, each operation's mode from `serviceModeFor` itself, the failure of each
 * dependency from the canonical page. Only `+page.server.ts` imports its values; the drawn section
 * travels as HTML, and none of this reaches the page's script.
 */
import { formatNumber } from '#lib/i18n/formatting.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { SITE_DAILY_TOKEN_CAP } from '#lib/server/ai/config.ts';
import type { ChangeStatus } from '#lib/server/docs/cost-discipline.ts';
import type { ResourceAdaptation } from '#lib/server/docs/resource-adaptation.ts';
import {
	OPERATION_CRITICALITY,
	RESOURCE_OPERATIONS,
	RESOURCE_PRESSURES,
	type ResourceCriticality,
	type ResourcePressure,
	type ServiceMode,
	SITE_PRESSURE_POLICY,
	serviceModeFor,
} from '#lib/server/entitlement/index.ts';
import { share } from './figures.ts';

const WORDS = {
	heading: m.scale_pr_heading,
	lead: m.scale_pr_lead,
	unknown: m.scale_pr_unknown,
	matrix: m.scale_pr_matrix,
	matrixNote: m.scale_pr_matrix_note,
	operation: m.scale_pr_operation,
	public: m.scale_pr_public,
	account: m.scale_pr_account,
	dependencies: m.scale_pr_dependencies,
	dependency: m.scale_pr_dependency,
	reading: m.scale_pr_reading,
	optionalWork: m.scale_pr_optional_work,
	bound: m.scale_pr_bound,
	held: m.scale_pr_held,
	status: m.scale_pr_status,
	ced: m.scale_pr_ced,
	assurance: m.scale_pr_assurance,
};

const LEVEL_NAME: Record<ResourcePressure, typeof m.scale_pr_normal> = {
	normal: m.scale_pr_normal,
	constrained: m.scale_pr_constrained,
	critical: m.scale_pr_critical,
	unknown: m.scale_pr_unknown,
};
const MODE_NAME: Record<ServiceMode, typeof m.scale_pr_live> = { live: m.scale_pr_live, prepared: m.scale_pr_prepared };
const CRITICALITY_NAME: Record<ResourceCriticality, typeof m.scale_pr_essential> = {
	essential: m.scale_pr_essential,
	required: m.scale_pr_required,
	optional: m.scale_pr_optional,
};
const STATUS_NAME: Record<ChangeStatus, typeof m.scale_pr_tested> = {
	proposed: m.scale_pr_proposed,
	implemented: m.scale_pr_implemented,
	tested: m.scale_pr_tested,
	deployed: m.scale_pr_deployed,
};

type KnownLevel = Exclude<ResourcePressure, 'unknown'>;

export function pressureView(adaptation: ResourceAdaptation, locale: Locale) {
	const say = (message: (inputs: Record<string, never>, options: { locale: Locale }) => string) =>
		message({}, { locale });
	const words = Object.fromEntries(Object.entries(WORDS).map(([key, message]) => [key, say(message)])) as {
		[K in keyof typeof WORDS]: string;
	};
	const policy = SITE_PRESSURE_POLICY;
	const percent = (value: number) => share(value, locale);
	const bounds: { level: KnownLevel; from: number; to: number }[] = [
		{ level: 'normal', from: 0, to: policy.enterConstrained },
		{ level: 'constrained', from: policy.enterConstrained, to: policy.enterCritical },
		{ level: 'critical', from: policy.enterCritical, to: 1 },
	];
	const seconds = (ms: number) => formatNumber(ms / 1000, locale);
	const mode = (value: ServiceMode) => ({ mode: value, name: say(MODE_NAME[value]) });
	return {
		words,
		gauge: m.scale_pr_gauge({ cap: formatNumber(SITE_DAILY_TOKEN_CAP, locale) }, { locale }),
		bands: bounds.map((band) => ({
			level: band.level,
			name: say(LEVEL_NAME[band.level]),
			width: band.to - band.from,
			range: `${percent(band.from)}–${percent(band.to)}`,
		})),
		leaves: [policy.leaveConstrained, policy.leaveCritical].map((at) => ({ at, text: percent(at) })),
		leaveNote: [
			`${say(LEVEL_NAME.constrained)}: ${m.scale_pr_enter({ share: percent(policy.enterConstrained) }, { locale })}, ${m.scale_pr_leave({ share: percent(policy.leaveConstrained) }, { locale })}.`,
			`${say(LEVEL_NAME.critical)}: ${m.scale_pr_enter({ share: percent(policy.enterCritical) }, { locale })}, ${m.scale_pr_leave({ share: percent(policy.leaveCritical) }, { locale })}.`,
		].join(' '),
		fresh: m.scale_pr_fresh({ fresh: seconds(policy.freshForMs) }, { locale }),
		unknownNote: m.scale_pr_unknown_note(
			{ hold: seconds(policy.unreadableHoldMs), max: seconds(policy.unreadableHoldMaxMs) },
			{ locale },
		),
		levels: RESOURCE_PRESSURES.map((level) => ({ level, name: say(LEVEL_NAME[level]) })),
		rows: RESOURCE_OPERATIONS.map((operation) => {
			const criticality = OPERATION_CRITICALITY[operation];
			return {
				operation,
				criticality: { level: criticality, name: say(CRITICALITY_NAME[criticality]) },
				cells: RESOURCE_PRESSURES.map((level) => ({
					public: mode(serviceModeFor(operation, 'public', level)),
					account: mode(serviceModeFor(operation, 'registered', level)),
				})),
			};
		}),
		dependencies: adaptation.dependencies.map((row) => ({
			...row,
			status: { kind: row.status, name: say(STATUS_NAME[row.status]) },
		})),
		links: {
			ced: `${localizeHref('/cost-efficiency', { locale })}#budgets`,
			assurance: `${localizeHref('/assurance', { locale })}#criticality`,
		},
	};
}

export type PressureView = ReturnType<typeof pressureView>;
