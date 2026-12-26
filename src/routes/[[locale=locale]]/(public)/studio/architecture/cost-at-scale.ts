/**
 * The overview's "Cost at scale" section, built for one locale in the build: the decision catalogue
 * matched to the Cost-Efficient Design comparisons (`#lib/ced/decision-cost.ts`), priced by the one
 * engine at the one dated price list, every number and word resolved here. Only `+page.server.ts`
 * imports this, so the page is a file and its script carries neither the engine, the prices nor the
 * words (a message called in a component ships every locale to every visitor). The component imports
 * only the type.
 */
import { AMPLIFICATION_BACKING, type AmplificationExampleId, type Growth } from '#lib/ced/amplification.ts';
import {
	DEMAND_LEVELS,
	decisionCosts,
	deliveriesAtScale,
	exampleAtDefaults,
	type PricedMonth,
} from '#lib/ced/decision-cost.ts';
import { DEFAULT_SCENARIO, type Delivery } from '#lib/ced/delivery-scenario.ts';
import type { PriceList, WorkloadResources } from '#lib/ced/workload-cost.ts';
import { formatNumber, formatPercent } from '#lib/i18n/formatting.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { DECISION_CATALOG } from '#patterns/architecture-engineering/index.ts';

/** The price list's facts shown beside its money (`#lib/ced/prices.json`). */
export interface PriceFacts extends PriceList {
	provider: string;
	plan: string;
	region: string;
	sources: string[];
	assumptions: string[];
}

const DELIVERY_LABEL: Record<Delivery, typeof m.ced_lab_delivery_static> = {
	static: m.ced_lab_delivery_static,
	cached: m.ced_lab_delivery_cached,
	dynamic: m.ced_lab_delivery_dynamic,
};

const EXAMPLE_WORDS: Record<
	AmplificationExampleId,
	{ title: typeof m.ced_amp_fan_out_title; grow: typeof m.ced_amp_fan_out_grow; bound: typeof m.ced_amp_fan_out_bound }
> = {
	'fan-out': { title: m.ced_amp_fan_out_title, grow: m.ced_amp_fan_out_grow, bound: m.ced_amp_fan_out_bound },
	'address-space': {
		title: m.ced_amp_address_space_title,
		grow: m.ced_amp_address_space_grow,
		bound: m.ced_amp_address_space_bound,
	},
	retries: { title: m.ced_amp_retries_title, grow: m.ced_amp_retries_grow, bound: m.ced_amp_retries_bound },
	'scale-out': { title: m.ced_amp_scale_out_title, grow: m.ced_amp_scale_out_grow, bound: m.ced_amp_scale_out_bound },
	quota: { title: m.ced_amp_quota_title, grow: m.ced_amp_quota_grow, bound: m.ced_amp_quota_bound },
};

/**
 * The section for one locale. `growthNames` are the canonical page's growth classes in their order
 * (`costDiscipline().growth`); `heldBy` resolves an example's contract to the canonical contract table's
 * "where" cell, or null where no gate holds the bound.
 */
export function costAtScale(
	prices: PriceFacts,
	locale: Locale,
	growthNames: readonly string[],
	heldBy: (id: AmplificationExampleId) => string | null,
) {
	const options = { locale };
	const number = (value: number) =>
		value === 0
			? '0'
			: formatNumber(value, locale, { maximumSignificantDigits: 3, notation: value >= 1e6 ? 'compact' : 'standard' });
	const money = (value: number | null) =>
		value === null
			? m.ced_lab_no_price({}, options)
			: formatNumber(value, locale, {
					style: 'currency',
					currency: prices.currency,
					...(value >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
				});
	const amount = (month: PricedMonth, unit: keyof WorkloadResources) =>
		number(month.lines.find((line) => line.unit === unit)?.amount ?? 0);
	const growth = (class_: Growth) => growthNames[class_] ?? String(class_);
	const asks = (value: number) =>
		m.studio_cost_demand({ asks: formatNumber(value, locale, { notation: 'compact' }) }, options);

	const costs = decisionCosts(DECISION_CATALOG.decisions);
	const matched = new Set(costs.flatMap((decision) => decision.alternatives.flatMap((entry) => entry.examples)));

	return {
		copy: {
			title: m.studio_cost_title({}, options),
			lead: m.studio_cost_lead({}, options),
			illustrative: m.studio_cost_illustrative({}, options),
			deliveryTitle: m.studio_cost_delivery_title({}, options),
			deliveryLead: m.studio_cost_delivery_lead(
				{
					document: formatNumber(DEFAULT_SCENARIO.documentKb, locale),
					assets: formatNumber(DEFAULT_SCENARIO.assetRequests, locale),
					assetKb: formatNumber(DEFAULT_SCENARIO.assetKb, locale),
					cpu: formatNumber(DEFAULT_SCENARIO.renderCpuMs, locale),
					hit: formatPercent(DEFAULT_SCENARIO.cacheHitRatio, locale),
				},
				options,
			),
			amplificationTitle: m.studio_cost_amplification_title({}, options),
			amplificationLead: m.studio_cost_amplification_lead({}, options),
			decisionsTitle: m.studio_cost_decisions_title({}, options),
			decisionsLead: m.studio_cost_decisions_lead({}, options),
			notCompared: m.studio_cost_not_compared({}, options),
			labLink: m.studio_cost_lab_link({}, options),
			example: m.ced_amp_example({}, options),
			design: m.studio_cost_design({}, options),
			growth: m.ced_amp_growth({}, options),
			perAsk: m.ced_amp_per_ask({}, options),
			calls: m.ced_amp_calls({}, options),
			invocations: m.ced_lab_unit_invocations({}, options),
			total: m.ced_lab_total({}, options),
			heldBy: m.ced_amp_held_by({}, options),
			noGate: m.ced_amp_no_gate({}, options),
			notForecast: m.ced_amp_not_forecast({}, options),
			omitted: m.ced_lab_omitted({}, options),
			assumptions: m.ced_lab_assumptions({}, options),
			moneyIntro: m.ced_lab_money_intro(
				{ provider: prices.provider, plan: prices.plan, region: prices.region, date: prices.checked },
				options,
			),
		},
		locale,
		lab: localizeHref('/cost-efficiency#lab', { locale }),
		demand: DEMAND_LEVELS.map(asks),
		deliveries: deliveriesAtScale(prices).map((entry) => ({
			delivery: entry.delivery,
			label: DELIVERY_LABEL[entry.delivery]({}, options),
			growth: growth(entry.growth),
			months: entry.months.map((month) => ({
				total: money(month.total),
				detail: m.studio_cost_cell(
					{
						invocations: amount(month, 'invocations'),
						cpu: amount(month, 'activeCpuHours'),
						transfer: amount(month, 'dataTransferGb'),
					},
					options,
				),
			})),
		})),
		examples: [...matched].map((id) => {
			const words = EXAMPLE_WORDS[id];
			const { designs } = exampleAtDefaults(id, prices);
			return {
				id,
				title: words.title({}, options),
				month: asks(designs[0].month.demand),
				heldBy: heldBy(id),
				records: [...AMPLIFICATION_BACKING[id].records],
				designs: designs.map((design, index) => ({
					label: (index === 0 ? words.grow : words.bound)({}, options),
					growth: growth(design.growth),
					invocations: number(design.work.invocations),
					calls: number(design.work.calls),
					total: money(design.month.total),
				})),
			};
		}),
		decisions: costs.map((cost) => {
			const decision = DECISION_CATALOG.decisions.find((entry) => entry.id === cost.decision);
			return {
				id: cost.decision,
				title: decision?.title ?? cost.decision,
				alternatives: cost.alternatives.map((entry) => ({
					id: entry.alternative,
					approach: decision?.alternatives.find((a) => a.id === entry.alternative)?.approach ?? entry.alternative,
					compared: [
						...(entry.delivery ? [DELIVERY_LABEL[entry.delivery]({}, options)] : []),
						...entry.examples.map((id) => EXAMPLE_WORDS[id].title({}, options)),
					],
				})),
			};
		}),
		prices: { sources: prices.sources, assumptions: prices.assumptions },
	};
}

export type CostAtScale = ReturnType<typeof costAtScale>;
