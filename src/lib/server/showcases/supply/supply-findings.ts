import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

export const SUPPLY_BENCHMARK = {
	trials: 556,
	startupKb: { eager: 454.5, adaptive: 439.2 },
	startupSavedKb: 15.2,
	startupRequests: { eager: 166, adaptive: 150 },
	sessionKb: { eager: 454.5, adaptive: 454.7 },
	readyMs: { eager: 9454, adaptive: 9166 },
	firstSheetMs: { eager: 153, adaptive: 419 },
	firstNotesMs: { eager: 117, adaptive: 435 },
	repeatSheetMs: { eager: 6.6, adaptive: 14.7 },
} as const;

type Pair = { eager: number; adaptive: number };
type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const MEASURES: { label: Message; basis: Message; values: Pair; unit?: 'kilobyte' | 'millisecond' }[] = [
	{
		label: m.showcase_supply_startup_code,
		basis: m.showcase_supply_basis_inferred,
		values: SUPPLY_BENCHMARK.startupKb,
		unit: 'kilobyte',
	},
	{
		label: m.showcase_supply_startup_requests,
		basis: m.showcase_supply_basis_observed,
		values: SUPPLY_BENCHMARK.startupRequests,
	},
	{
		label: m.showcase_supply_session_code,
		basis: m.showcase_supply_basis_inferred,
		values: SUPPLY_BENCHMARK.sessionKb,
		unit: 'kilobyte',
	},
	{
		label: m.showcase_supply_ready,
		basis: m.showcase_supply_basis_noise,
		values: SUPPLY_BENCHMARK.readyMs,
		unit: 'millisecond',
	},
	{
		label: m.showcase_supply_first_sheet,
		basis: m.showcase_supply_basis_simulated,
		values: SUPPLY_BENCHMARK.firstSheetMs,
		unit: 'millisecond',
	},
	{
		label: m.showcase_supply_first_notes,
		basis: m.showcase_supply_basis_simulated,
		values: SUPPLY_BENCHMARK.firstNotesMs,
		unit: 'millisecond',
	},
	{
		label: m.showcase_supply_repeat_sheet,
		basis: m.showcase_supply_basis_observed,
		values: SUPPLY_BENCHMARK.repeatSheetMs,
		unit: 'millisecond',
	},
];

const RULES: { name: Message; rule: Message }[] = [
	{ name: m.showcase_supply_discovery, rule: m.showcase_supply_discovery_rule },
	{ name: m.showcase_supply_supply, rule: m.showcase_supply_supply_rule },
	{ name: m.showcase_supply_initialization, rule: m.showcase_supply_initialization_rule },
	{ name: m.showcase_supply_suspension, rule: m.showcase_supply_suspension_rule },
	{ name: m.showcase_supply_retention, rule: m.showcase_supply_retention_rule },
];

const PAGES: { href: string; label: Message }[] = [
	{ href: '/showcases/supply/desk/eager', label: m.showcase_supply_page_eager },
	{ href: '/showcases/supply/desk/adaptive', label: m.showcase_supply_page_adaptive },
	{ href: '/showcases/supply/inspector', label: m.showcase_supply_page_inspector },
];

const EAGER_REASONS: Message[] = [
	m.showcase_supply_eager_small,
	m.showcase_supply_eager_used,
	m.showcase_supply_eager_slow,
	m.showcase_supply_eager_offline,
];

const LIMITS: Message[] = [
	m.showcase_supply_limit_scale,
	m.showcase_supply_limit_devices,
	m.showcase_supply_limit_delay,
	m.showcase_supply_limit_phone,
];

export function supplyFindings(locale: Locale) {
	const say = (message: Message) => message({}, { locale });
	const number = (value: number, unit?: string) =>
		new Intl.NumberFormat(locale, {
			maximumFractionDigits: 1,
			...(unit ? { style: 'unit', unit, unitDisplay: 'short' } : {}),
		}).format(value);
	const { startupSavedKb, trials } = SUPPLY_BENCHMARK;
	return {
		lede: say(m.showcase_supply_lede),
		pagesHeading: say(m.showcase_supply_pages_heading),
		pages: PAGES.map(({ href, label }) => ({ href, label: say(label) })),
		verdictHeading: say(m.showcase_supply_verdict_heading),
		verdict: m.showcase_supply_verdict({ saved: number(startupSavedKb, 'kilobyte') }, { locale }),
		tableCaption: m.showcase_supply_table_caption({ trials: number(trials) }, { locale }),
		columns: [
			m.showcase_supply_column_measure,
			m.showcase_supply_column_eager,
			m.showcase_supply_column_adaptive,
			m.showcase_supply_column_basis,
		].map(say),
		measures: MEASURES.map(({ label, basis, values, unit }) => ({
			label: say(label),
			eager: number(values.eager, unit),
			adaptive: number(values.adaptive, unit),
			basis: say(basis),
		})),
		rulesHeading: say(m.showcase_supply_rules_heading),
		rulesIntro: say(m.showcase_supply_rules_intro),
		rules: RULES.map(({ name, rule }) => ({ name: say(name), rule: say(rule) })),
		calculatorHeading: say(m.showcase_supply_calculator_heading),
		calculatorIntro: say(m.showcase_supply_calculator_intro),
		calculatorOpen: say(m.showcase_supply_calculator_open),
		calculatorFailed: say(m.showcase_supply_calculator_failed),
		eagerHeading: say(m.showcase_supply_eager_heading),
		eagerReasons: EAGER_REASONS.map(say),
		limitsHeading: say(m.showcase_supply_limits_heading),
		limits: LIMITS.map(say),
	};
}
