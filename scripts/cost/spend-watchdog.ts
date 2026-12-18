/**
 * Spend watchdog for one project: report-only, never pauses, never resumes.
 *
 *   VERCEL_TOKEN=… bun run scripts/cost/spend-watchdog.ts --team <team id> --project v10r --state <file> [--simulate]
 *   bun run scripts/cost/spend-watchdog.ts --project v10r --state <file> --acknowledge "<note>"
 *
 * One read per run: the project's previous and running charge day. `--simulate` records a proposed
 * pause in the state file, once, until the owner acknowledges it. Exit codes: `EXIT_CODES`.
 * Design, replays and open owner decisions: issues #284 and #297.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface Charge {
	ServiceName: string;
	BilledCost: number | null;
	EffectiveCost: number | null;
	ConsumedQuantity?: number | null;
	ChargePeriodStart: string;
	BillingPeriodStart: string;
	BillingCurrency?: string;
	Tags?: Record<string, string> | null;
}

export interface Thresholds {
	warnInvocationsPerHour: number;
	pauseInvocationsPerHour: number;
	pauseAfterReadings: number;
	allowanceUsd: number;
	staleAfterHours: number;
	maxGapHours: number;
}

export const PROPOSED_THRESHOLDS: Thresholds = {
	warnInvocationsPerHour: 10_000,
	pauseInvocationsPerHour: 50_000,
	pauseAfterReadings: 2,
	allowanceUsd: 20,
	staleAfterHours: 6,
	maxGapHours: 2,
};

export const PLAN_SERVICES = ['Pro'];
const INVOCATIONS_SERVICE = 'Function Invocations';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CHARGE_DAY_OFFSET = 8 * HOUR;

export interface DayTotal {
	usage: number;
	billed: number;
	invocations: number;
	period: string;
}

export interface ProposedPause {
	project: string;
	at: string;
	reason: string;
}

export interface Acknowledgement {
	at: string;
	note: string;
	fromDay: string;
	day: string;
	drained: boolean;
	offsets: Record<string, number>;
}

export interface WatchState {
	project: string;
	snapshot: { at: string; days: Record<string, DayTotal> } | null;
	ledger: Record<string, DayTotal>;
	acknowledgement: Acknowledgement | null;
	highRateStreak: number;
	proposedPause: ProposedPause | null;
}

export type WatchStatus = 'ok' | 'warn' | 'pause' | 'unknown';
export type ActionOutcome = 'none' | 'would-pause' | 'simulated-pause' | 'already-proposed';

export const EXIT_CODES = { ok: 0, usage: 2, warn: 10, pause: 20, unknown: 30, readFailure: 40 } as const;

export interface TeamCredit {
	state: 'covering' | 'exhausted' | 'unknown';
	teamUsage: number;
	teamBilled: number;
}

export interface Reading {
	days: Record<string, DayTotal>;
	records: number;
	projectRecords: number;
	credit: TeamCredit;
	unknown: string[];
}

export interface WatchVerdict {
	status: WatchStatus;
	action: ActionOutcome;
	reasons: string[];
	unknown: string[];
	reading: Reading;
	invocationsPerHour: number | null;
	usagePerHour: number | null;
	usageSinceBaseline: number | null;
	forecast: number | null;
	next: WatchState;
}

export function emptyState(project: string): WatchState {
	return { project, snapshot: null, ledger: {}, acknowledgement: null, highRateStreak: 0, proposedPause: null };
}

export function chargeDayStart(at: number): number {
	return Math.floor((at - CHARGE_DAY_OFFSET) / DAY) * DAY + CHARGE_DAY_OFFSET;
}

const dayKey = (start: number) => new Date(start).toISOString();

export function chargeWindow(now: number): { from: string; to: string; days: [string, string] } {
	const running = chargeDayStart(now);
	return {
		from: dayKey(running - DAY),
		to: dayKey(running + DAY),
		days: [dayKey(running - DAY), dayKey(running)],
	};
}

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function readWindow(charges: readonly Charge[], project: string, now: number, thresholds: Thresholds): Reading {
	const [previousDay, runningDay] = chargeWindow(now).days;
	const days: Record<string, DayTotal> = {};
	const unknown: string[] = [];
	let projectRecords = 0;
	let unscoped = 0;
	let invalid = 0;
	let teamUsage = 0;
	let teamBilled = 0;
	let teamCostKnown = true;

	for (const charge of charges) {
		const start = Date.parse(charge.ChargePeriodStart);
		if (!Number.isFinite(start) || !charge.BillingPeriodStart || Number.isNaN(Date.parse(charge.BillingPeriodStart))) {
			invalid += 1;
			continue;
		}
		const day = dayKey(chargeDayStart(start));
		if (day !== previousDay && day !== runningDay) continue;
		if (charge.BillingCurrency && charge.BillingCurrency !== 'USD') invalid += 1;
		if (PLAN_SERVICES.includes(charge.ServiceName)) continue;

		if (isAmount(charge.EffectiveCost) && isAmount(charge.BilledCost)) {
			teamUsage += charge.EffectiveCost;
			teamBilled += charge.BilledCost;
		} else teamCostKnown = false;

		const owner = charge.Tags?.ProjectName;
		if (!owner) {
			unscoped += 1;
			continue;
		}
		if (owner !== project) continue;
		projectRecords += 1;
		const quantity = charge.ConsumedQuantity ?? 0;
		if (!isAmount(charge.EffectiveCost) || !isAmount(charge.BilledCost) || !isAmount(quantity)) {
			invalid += 1;
			continue;
		}
		const total = days[day] ?? { usage: 0, billed: 0, invocations: 0, period: charge.BillingPeriodStart };
		if (total.period !== charge.BillingPeriodStart) invalid += 1;
		total.usage += charge.EffectiveCost;
		total.billed += charge.BilledCost;
		if (charge.ServiceName === INVOCATIONS_SERVICE) total.invocations += quantity;
		days[day] = total;
	}

	const hoursIntoDay = (now - Date.parse(runningDay)) / HOUR;
	if (charges.length === 0) unknown.push('billing answered no records');
	if (invalid > 0) unknown.push(`${invalid} invalid record(s)`);
	if (unscoped > 0) unknown.push(`${unscoped} usage record(s) carry no project`);
	if (!days[previousDay]) unknown.push(`no ${project} record for the previous charge day`);
	if (!days[runningDay] && hoursIntoDay >= thresholds.staleAfterHours)
		unknown.push(`no ${project} record for the running charge day ${hoursIntoDay.toFixed(1)} h after it opened`);

	const credit: TeamCredit = {
		state: !teamCostKnown || teamUsage === 0 ? 'unknown' : teamBilled > 0 ? 'exhausted' : 'covering',
		teamUsage,
		teamBilled,
	};
	return { days, records: charges.length, projectRecords, credit, unknown };
}

function periodEnd(periodStart: string): number {
	const start = new Date(periodStart);
	return Date.UTC(
		start.getUTCFullYear(),
		start.getUTCMonth() + 1,
		start.getUTCDate(),
		start.getUTCHours(),
		start.getUTCMinutes(),
	);
}

function usageSinceBaseline(state: WatchState, period: string, latestDay: string): number | null {
	const ack = state.acknowledgement;
	const from = Math.max(Date.parse(period), ack ? Date.parse(ack.fromDay) : 0);
	let sum = 0;
	for (let day = from; day <= Date.parse(latestDay); day += DAY) {
		const total = state.ledger[dayKey(day)];
		if (!total || total.period !== period) return null;
		sum += total.usage - (ack?.offsets[dayKey(day)] ?? 0);
	}
	return Math.max(0, sum);
}

export function assess(
	state: WatchState,
	charges: readonly Charge[],
	now: number,
	mode: 'report' | 'simulate',
	thresholds: Thresholds = PROPOSED_THRESHOLDS,
): WatchVerdict {
	const reading = readWindow(charges, state.project, now, thresholds);
	const unknown = [...reading.unknown];
	const reasons: string[] = [];
	const base = { reading, invocationsPerHour: null, usagePerHour: null, usageSinceBaseline: null, forecast: null };
	const awaiting = state.proposedPause ? 'already-proposed' : 'none';

	if (unknown.length > 0) {
		return {
			...base,
			status: 'unknown',
			action: awaiting,
			reasons,
			unknown,
			next: { ...state, highRateStreak: 0 },
		};
	}

	const days = Object.keys(reading.days).sort();
	const latestDay = days.at(-1) as string;
	const period = reading.days[latestDay].period;
	const ledger: Record<string, DayTotal> = {};
	for (const [day, total] of Object.entries({ ...state.ledger, ...reading.days }))
		if (total.period === period) ledger[day] = total;
	const next: WatchState = { ...state, ledger, snapshot: { at: new Date(now).toISOString(), days: reading.days } };

	let invocationsPerHour: number | null = null;
	let freshInvocationsPerHour: number | null = null;
	let usagePerHour: number | null = null;
	const ack = state.acknowledgement;
	const elapsedHours = state.snapshot ? (now - Date.parse(state.snapshot.at)) / HOUR : null;
	if (elapsedHours === null) unknown.push('no earlier reading to measure a rate against');
	else if (elapsedHours <= 0 || elapsedHours > thresholds.maxGapHours)
		unknown.push(`last reading ${elapsedHours.toFixed(1)} h ago, outside 0–${thresholds.maxGapHours} h`);
	else {
		let invocations = 0;
		let freshInvocations = 0;
		let usage = 0;
		for (const day of days) {
			const before = state.snapshot?.days[day];
			const recorded = Math.max(0, reading.days[day].invocations - (before?.invocations ?? 0));
			invocations += recorded;
			if (!ack || day > ack.day) freshInvocations += recorded;
			usage += Math.max(0, reading.days[day].usage - (before?.usage ?? 0));
		}
		invocationsPerHour = invocations / elapsedHours;
		freshInvocationsPerHour = freshInvocations / elapsedHours;
		usagePerHour = usage / elapsedHours;
	}

	const sinceBaseline = usageSinceBaseline(next, period, latestDay);
	const forecast =
		sinceBaseline === null || usagePerHour === null
			? null
			: sinceBaseline + usagePerHour * Math.max(0, (periodEnd(period) - now) / HOUR);
	const verdict = { reading, invocationsPerHour, usagePerHour, usageSinceBaseline: sinceBaseline, forecast };

	if (invocationsPerHour === null || freshInvocationsPerHour === null || usagePerHour === null) {
		return { ...verdict, status: 'unknown', action: awaiting, reasons, unknown, next: { ...next, highRateStreak: 0 } };
	}

	const drained = !ack || ack.drained || invocationsPerHour < thresholds.pauseInvocationsPerHour;
	const pauseRate = drained ? invocationsPerHour : freshInvocationsPerHour;
	const highRate = pauseRate >= thresholds.pauseInvocationsPerHour;
	const warnRate = invocationsPerHour >= thresholds.warnInvocationsPerHour;
	const streak = highRate ? state.highRateStreak + 1 : 0;
	const overAllowance = sinceBaseline !== null && sinceBaseline > thresholds.allowanceUsd;
	const forecastOver = forecast !== null && forecast > thresholds.allowanceUsd;
	if (sinceBaseline === null) unknown.push('usage since the baseline: the ledger has a gap');

	if (streak >= thresholds.pauseAfterReadings) reasons.push(`rate at pause level for ${streak} readings`);
	else if (highRate) reasons.push(`rate at pause level (${streak} of ${thresholds.pauseAfterReadings} readings)`);
	else if (warnRate && !drained)
		reasons.push(`rate at warning level while usage acknowledged on ${ack?.day} is still being recorded`);
	else if (warnRate) reasons.push('rate at warning level');
	if (overAllowance) reasons.push('usage since the baseline is over the allowance');
	else if (forecastOver) reasons.push('forecast for the period is over the allowance');

	const pause =
		streak >= thresholds.pauseAfterReadings || (overAllowance && pauseRate >= thresholds.warnInvocationsPerHour);
	const status: WatchStatus = pause ? 'pause' : warnRate || overAllowance || forecastOver ? 'warn' : 'ok';

	let action: ActionOutcome = awaiting;
	let proposedPause = state.proposedPause;
	if (pause && !proposedPause) {
		if (mode === 'simulate') {
			proposedPause = { project: state.project, at: new Date(now).toISOString(), reason: reasons.join('; ') };
			action = 'simulated-pause';
		} else action = 'would-pause';
	}

	return {
		...verdict,
		status,
		action,
		reasons,
		unknown,
		next: {
			...next,
			acknowledgement: ack ? { ...ack, drained } : null,
			highRateStreak: streak,
			proposedPause,
		},
	};
}

export function acknowledge(state: WatchState, now: number, note: string): WatchState {
	const days = state.snapshot?.days ?? {};
	const offsets = Object.fromEntries(Object.entries(days).map(([day, total]) => [day, total.usage]));
	const fromDay = Object.keys(days).sort()[0] ?? dayKey(chargeDayStart(now));
	return {
		...state,
		acknowledgement: {
			at: new Date(now).toISOString(),
			note,
			fromDay,
			day: dayKey(chargeDayStart(now)),
			drained: false,
			offsets,
		},
		highRateStreak: 0,
		proposedPause: null,
	};
}

export function exitCode(status: WatchStatus): number {
	return EXIT_CODES[status];
}

export function report(verdict: WatchVerdict, project: string, now: number): string[] {
	const money = (value: number | null) => (value === null ? 'unknown' : `$${value.toFixed(2)}`);
	const rate = (value: number | null) => (value === null ? 'unknown' : `${Math.round(value).toLocaleString('en')}/h`);
	const { reading } = verdict;
	return [
		`[spend-watchdog] ${project} ${new Date(now).toISOString()} status=${verdict.status} action=${verdict.action}`,
		`  read: ${reading.records} records, ${reading.projectRecords} for ${project}; team credit ${reading.credit.state}`,
		`  rate: ${rate(verdict.invocationsPerHour)} invocations, ${money(verdict.usagePerHour)}/h usage`,
		`  since baseline: ${money(verdict.usageSinceBaseline)} usage; period forecast ${money(verdict.forecast)}`,
		...verdict.reasons.map((reason) => `  reason: ${reason}`),
		...verdict.unknown.map((gap) => `  unknown: ${gap}`),
		...(verdict.next.proposedPause
			? [
					`  proposed pause of ${verdict.next.proposedPause.project} since ${verdict.next.proposedPause.at}: awaiting the owner`,
				]
			: []),
	];
}

function flag(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

function loadState(path: string, project: string): WatchState {
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		return emptyState(project);
	}
	const state = JSON.parse(text) as WatchState;
	if (state.project !== project) throw new Error(`state file belongs to ${state.project}, not ${project}`);
	return state;
}

function saveState(path: string, state: WatchState): void {
	writeFileSync(`${path}.tmp`, `${JSON.stringify(state, null, '\t')}\n`);
	renameSync(`${path}.tmp`, path);
}

async function fetchWindow(team: string, now: number, token: string): Promise<Charge[]> {
	const { from, to } = chargeWindow(now);
	const query = new URLSearchParams({ teamId: team, from, to });
	const response = await fetch(`https://api.vercel.com/v1/billing/charges?${query}`, {
		headers: { authorization: `Bearer ${token}` },
	});
	if (!response.ok) throw new Error(`billing charges answered ${response.status}`);
	return (await response.text())
		.split('\n')
		.filter((line) => line.trim().startsWith('{'))
		.map((line) => JSON.parse(line) as Charge);
}

if (import.meta.main) {
	const project = flag('project');
	const statePath = flag('state');
	if (!project || !statePath) {
		console.error(
			'usage: spend-watchdog.ts --project <name> --state <file> (--team <id> [--simulate] | --acknowledge <note>)',
		);
		process.exit(EXIT_CODES.usage);
	}
	const now = Date.now();
	let state: WatchState;
	try {
		state = loadState(statePath, project);
	} catch (failure) {
		console.error(`[spend-watchdog] ${(failure as Error).message}`);
		process.exit(EXIT_CODES.usage);
	}
	const note = flag('acknowledge');
	if (note !== undefined) {
		saveState(statePath, acknowledge(state, now, note));
		console.log(`[spend-watchdog] ${project}: acknowledged at ${new Date(now).toISOString()}; baseline reset`);
		process.exit(EXIT_CODES.ok);
	}
	const token = process.env.VERCEL_TOKEN;
	const team = flag('team');
	if (!token || !team) {
		console.error('usage: VERCEL_TOKEN=… spend-watchdog.ts --team <id> --project <name> --state <file> [--simulate]');
		process.exit(EXIT_CODES.usage);
	}
	let charges: Charge[];
	try {
		charges = await fetchWindow(team, now, token);
	} catch (failure) {
		console.error(`[spend-watchdog] ${project}: read failed: ${(failure as Error).message}`);
		process.exit(EXIT_CODES.readFailure);
	}
	const verdict = assess(state, charges, now, process.argv.includes('--simulate') ? 'simulate' : 'report');
	saveState(statePath, verdict.next);
	for (const line of report(verdict, project, now)) console.log(line);
	process.exit(exitCode(verdict.status));
}
