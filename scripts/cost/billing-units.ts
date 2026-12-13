/**
 * Billing units: one project's daily resource units from saved FOCUS billing charges, offline.
 *
 *   bun run scripts/cost/billing-units.ts <charges.json>… [--project v10r]
 *
 * Each file is one 08:00 UTC billing day as read: a `list_billing_charges` result (summary plus a
 * bounded sample), a JSON array of FOCUS rows, or the JSON lines the charges endpoint streams. Units
 * come before dollars; what the file cannot show is printed as unknown, never as zero.
 * Method and reading rules: the #208 report, https://github.com/ApeDevil/v10r/issues/208.
 */
import { readFileSync } from 'node:fs';

export interface ChargeRecord {
	BilledCost: number | null;
	EffectiveCost: number | null;
	ListCost: number | null;
	BillingCurrency: string;
	ChargeCategory: string;
	ChargeClass: string | null;
	ChargePeriodStart: string;
	ChargePeriodEnd: string;
	ConsumedQuantity: number | null;
	ConsumedUnit: string | null;
	ServiceName: string;
	Tags: Record<string, string> | null;
}

interface ServiceTotal {
	serviceName: string;
	effectiveCost: number;
	recordCount: number;
}

export interface ChargeExport {
	periodStart: string;
	periodEnd: string;
	records: ChargeRecord[];
	serviceTotals: ServiceTotal[] | null;
	recordCount: number;
}

export const UNIT_METRICS = {
	invocations: { service: 'Function Invocations', unit: 'Invocations' },
	activeCpuHours: { service: 'Fluid Active CPU', unit: 'hour' },
	originTransferGb: { service: 'Fast Origin Transfer', unit: 'gigabyte' },
	memoryGbHours: { service: 'Fluid Provisioned Memory', unit: 'gigabyte-hour' },
	cdnRequests: { service: 'CDN Requests', unit: 'Requests' },
	buildMinutes: { service: 'Build CPU Minutes', unit: 'minute' },
} as const;

export type UnitMetric = keyof typeof UNIT_METRICS;

export type Coverage = 'complete' | 'bounded' | 'unknown';

export interface UnitReading {
	amount: number | null;
	upper: number | null;
	coverage: Coverage;
}

export interface UnitDay {
	periodStart: string;
	periodEnd: string;
	project: string;
	units: Record<UnitMetric, UnitReading>;
	billedCost: number;
	effectiveCost: number;
	effectiveCostUpper: number;
	creditCovered: number;
	cpuMsPerInvocation: number | null;
	originKbPerInvocation: number | null;
	effectiveUsdPer1kInvocations: number | null;
	warnings: string[];
}

export const RATIO_SPREAD = 0.02;

export function readChargeExport(text: string): ChargeExport {
	const trimmed = text.trim();
	if (trimmed.startsWith('{') && !trimmed.includes('\n{')) {
		const parsed = JSON.parse(trimmed);
		const result = parsed.result ?? parsed;
		if (Array.isArray(result.sample)) {
			return {
				periodStart: result.summary.periodStart,
				periodEnd: result.summary.periodEnd,
				records: result.sample,
				serviceTotals: result.byService,
				recordCount: result.summary.recordCount,
			};
		}
	}
	const records: ChargeRecord[] = trimmed.startsWith('[')
		? JSON.parse(trimmed)
		: trimmed
				.split('\n')
				.filter((line) => line.trim().startsWith('{'))
				.map((line) => JSON.parse(line));
	const starts = records.map((record) => record.ChargePeriodStart).sort();
	const ends = records.map((record) => record.ChargePeriodEnd).sort();
	return {
		periodStart: starts[0] ?? '',
		periodEnd: ends.at(-1) ?? '',
		records,
		serviceTotals: null,
		recordCount: records.length,
	};
}

interface Omission {
	records: number;
	effectiveCost: number;
	lowestUnitPrice: number | null;
}

function omitted(file: ChargeExport, service: string): Omission | null {
	if (file.records.length === file.recordCount) return { records: 0, effectiveCost: 0, lowestUnitPrice: null };
	const total = file.serviceTotals?.find((entry) => entry.serviceName === service);
	if (!total) return null;
	const held = file.records.filter((record) => record.ServiceName === service);
	const prices = held
		.filter((record) => record.ConsumedQuantity && record.EffectiveCost)
		.map((record) => (record.EffectiveCost ?? 0) / (record.ConsumedQuantity ?? 1));
	return {
		records: total.recordCount - held.length,
		effectiveCost: Math.max(
			0,
			total.effectiveCost - held.reduce((sum, record) => sum + (record.EffectiveCost ?? 0), 0),
		),
		lowestUnitPrice: prices.length > 0 ? Math.min(...prices) : null,
	};
}

function reading(amount: number, omission: Omission | null): UnitReading {
	if (omission === null) return { amount: amount || null, upper: null, coverage: 'unknown' };
	if (omission.records === 0) return { amount, upper: amount, coverage: 'complete' };
	if (omission.effectiveCost === 0 || omission.lowestUnitPrice === null) {
		return { amount: amount || null, upper: null, coverage: 'unknown' };
	}
	return { amount, upper: amount + omission.effectiveCost / omission.lowestUnitPrice, coverage: 'bounded' };
}

function tight(value: UnitReading): boolean {
	if (value.amount === null || value.upper === null) return false;
	return value.upper <= value.amount * (1 + RATIO_SPREAD);
}

function ratio(numerator: UnitReading, denominator: UnitReading, scale: number): number | null {
	if (!tight(numerator) || !tight(denominator) || !denominator.amount) return null;
	return ((numerator.amount ?? 0) * scale) / denominator.amount;
}

export function unitDay(file: ChargeExport, project: string): UnitDay {
	const warnings: string[] = [];
	const mine = file.records.filter((record) => record.Tags?.ProjectName === project);
	const currencies = new Set(file.records.map((record) => record.BillingCurrency));
	if (currencies.size > 1) warnings.push(`more than one billing currency: ${[...currencies].join(', ')}`);
	const outside = file.records.filter(
		(record) => record.ChargePeriodStart < file.periodStart || record.ChargePeriodEnd > file.periodEnd,
	);
	if (outside.length > 0)
		warnings.push(`${outside.length} records fall outside ${file.periodStart} → ${file.periodEnd}`);
	const corrections = mine.filter((record) => record.ChargeClass === 'Correction').length;
	if (corrections > 0) warnings.push(`${corrections} correction records: an earlier period was revised`);
	const nonUsage = new Set(mine.map((record) => record.ChargeCategory).filter((category) => category !== 'Usage'));
	if (nonUsage.size > 0) warnings.push(`charge categories besides Usage: ${[...nonUsage].join(', ')}`);

	const units = {} as Record<UnitMetric, UnitReading>;
	for (const [metric, { service, unit }] of Object.entries(UNIT_METRICS) as [
		UnitMetric,
		(typeof UNIT_METRICS)[UnitMetric],
	][]) {
		const rows = mine.filter((record) => record.ServiceName === service);
		const foreign = rows.filter((record) => record.ConsumedUnit !== unit);
		if (foreign.length > 0) {
			warnings.push(`${service}: unit ${foreign[0]?.ConsumedUnit} where ${unit} was expected`);
			units[metric] = { amount: null, upper: null, coverage: 'unknown' };
			continue;
		}
		const amount = rows.reduce((sum, record) => sum + (record.ConsumedQuantity ?? 0), 0);
		units[metric] = reading(amount, omitted(file, service));
	}

	const sum = (pick: (record: ChargeRecord) => number | null) =>
		mine.reduce((total, record) => total + (pick(record) ?? 0), 0);
	const billedCost = sum((record) => record.BilledCost);
	const effectiveCost = sum((record) => record.EffectiveCost);
	const services = new Set([
		...mine.map((record) => record.ServiceName),
		...(file.serviceTotals ?? []).map((entry) => entry.serviceName),
	]);
	const unseenCost = [...services].reduce((total, service) => total + (omitted(file, service)?.effectiveCost ?? 0), 0);
	const unheld = [...services].filter(
		(service) => (omitted(file, service)?.records ?? 0) > 0 && !mine.some((record) => record.ServiceName === service),
	);
	if (unheld.length > 0) warnings.push(`not in the sample for this project, share unknown: ${unheld.join(', ')}`);

	return {
		periodStart: file.periodStart,
		periodEnd: file.periodEnd,
		project,
		units,
		billedCost,
		effectiveCost,
		effectiveCostUpper: effectiveCost + unseenCost,
		creditCovered: effectiveCost - billedCost,
		cpuMsPerInvocation: ratio(units.activeCpuHours, units.invocations, 3_600_000),
		originKbPerInvocation: ratio(units.originTransferGb, units.invocations, 1_000_000),
		effectiveUsdPer1kInvocations:
			tight(units.invocations) &&
			effectiveCost + unseenCost <= effectiveCost * (1 + RATIO_SPREAD) &&
			units.invocations.amount
				? (effectiveCost * 1000) / units.invocations.amount
				: null,
		warnings,
	};
}

function number(value: number, digits: number): string {
	return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

function shown(value: UnitReading, digits: number): string {
	if (value.amount === null) return 'unknown';
	if (value.coverage === 'complete') return number(value.amount, digits);
	if (value.upper === null) return `≥${number(value.amount, digits)}`;
	const [low, high] = [number(value.amount, digits), number(value.upper, digits)];
	return low === high ? low : `${low}–${high}`;
}

function fixed(value: number | null, digits: number): string {
	return value === null ? 'unknown' : value.toFixed(digits);
}

export function unitTable(days: readonly UnitDay[]): string {
	const head =
		'| day (08:00 UTC) | invocations | CPU h | origin GB | memory GB-h | CDN requests | ms CPU/inv | KB origin/inv | effective $ | billed $ | credit-covered $ | $/1k inv |';
	const rule = `|${'---|'.repeat(12)}`;
	const rows = days.map((day) =>
		[
			day.periodStart.slice(0, 10),
			shown(day.units.invocations, 0),
			shown(day.units.activeCpuHours, 3),
			shown(day.units.originTransferGb, 3),
			shown(day.units.memoryGbHours, 2),
			shown(day.units.cdnRequests, 0),
			fixed(day.cpuMsPerInvocation, 0),
			fixed(day.originKbPerInvocation, 0),
			day.effectiveCostUpper > day.effectiveCost * (1 + RATIO_SPREAD)
				? `${fixed(day.effectiveCost, 3)}–${fixed(day.effectiveCostUpper, 3)}`
				: fixed(day.effectiveCost, 3),
			fixed(day.billedCost, 3),
			fixed(day.creditCovered, 3),
			fixed(day.effectiveUsdPer1kInvocations, 4),
		].join(' | '),
	);
	return [head, rule, ...rows.map((row) => `| ${row} |`)].join('\n');
}

if (import.meta.main) {
	const paths = process.argv
		.slice(2)
		.filter((arg, index, all) => !arg.startsWith('--') && all[index - 1] !== '--project');
	const projectAt = process.argv.indexOf('--project');
	const project = projectAt === -1 ? 'v10r' : process.argv[projectAt + 1];
	if (paths.length === 0 || !project) {
		console.error('usage: bun run scripts/cost/billing-units.ts <charges.json>… [--project <name>]');
		process.exit(2);
	}
	const days = paths
		.map((path) => unitDay(readChargeExport(readFileSync(path, 'utf8')), project))
		.sort((a, b) => a.periodStart.localeCompare(b.periodStart));
	console.log(unitTable(days));
	for (const day of days)
		for (const warning of day.warnings) console.log(`${day.periodStart.slice(0, 10)}: ${warning}`);
}
