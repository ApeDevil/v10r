import {
	type ActionOutcome,
	assess,
	type Charge,
	chargeDayStart,
	chargeWindow,
	emptyState,
	PROPOSED_THRESHOLDS,
	type Thresholds,
	type WatchState,
	type WatchStatus,
} from './spend-watchdog.ts';

export interface HourlyUse {
	usage: number;
	invocations: number;
}

export type UseProfile = (hourStart: number) => HourlyUse;

export interface BillingWorld {
	projects: Record<string, UseProfile>;
	periodStarts: readonly string[];
	creditUsd: number;
	lagHours: number;
	untaggedUsage?: UseProfile;
}

const HOUR = 3_600_000;

function periodOf(world: BillingWorld, at: number): string {
	return world.periodStarts.filter((start) => Date.parse(start) <= at).at(-1) ?? world.periodStarts[0];
}

export function recordedCharges(world: BillingWorld, now: number): Charge[] {
	const { days } = chargeWindow(now);
	const visibleUntil = now - world.lagHours * HOUR;
	const firstWindowDay = Date.parse(days[0]);
	const totals = new Map<string, { usage: number; billed: number; invocations: number; period: string }>();
	const creditUsed = new Map<string, number>();
	const owners = [
		...Object.entries(world.projects),
		...(world.untaggedUsage ? [['', world.untaggedUsage] as const] : []),
	];
	const earliest = Date.parse(periodOf(world, firstWindowDay));

	for (let hour = earliest; hour < visibleUntil; hour += HOUR) {
		const period = periodOf(world, hour);
		const day = new Date(chargeDayStart(hour)).toISOString();
		const recorded = Math.min(1, (visibleUntil - hour) / HOUR);
		for (const [project, profile] of owners) {
			const hourly = profile(hour);
			const use = { usage: hourly.usage * recorded, invocations: hourly.invocations * recorded };
			const used = creditUsed.get(period) ?? 0;
			const billed = Math.max(0, used + use.usage - world.creditUsd) - Math.max(0, used - world.creditUsd);
			creditUsed.set(period, used + use.usage);
			if (hour < firstWindowDay) continue;
			const key = `${day}|${project}`;
			const total = totals.get(key) ?? { usage: 0, billed: 0, invocations: 0, period };
			total.usage += use.usage;
			total.billed += billed;
			total.invocations += use.invocations;
			totals.set(key, total);
		}
	}

	const charges: Charge[] = [];
	for (const day of days) {
		if (Date.parse(day) > now) continue;
		charges.push({
			ServiceName: 'Pro',
			BilledCost: 0.67,
			EffectiveCost: 0.67,
			ChargePeriodStart: day,
			BillingPeriodStart: periodOf(world, Date.parse(day)),
		});
	}
	for (const [key, total] of totals) {
		const [day, project] = key.split('|');
		const tags = project ? { ProjectName: project } : null;
		const share = total.usage > 0 ? total.billed / total.usage : 0;
		charges.push({
			ServiceName: 'Function Invocations',
			BilledCost: total.usage * 0.2 * share,
			EffectiveCost: total.usage * 0.2,
			ConsumedQuantity: total.invocations,
			ChargePeriodStart: day,
			BillingPeriodStart: total.period,
			Tags: tags,
		});
		charges.push({
			ServiceName: 'Fluid Active CPU',
			BilledCost: total.usage * 0.8 * share,
			EffectiveCost: total.usage * 0.8,
			ConsumedQuantity: 0,
			ChargePeriodStart: day,
			BillingPeriodStart: total.period,
			Tags: tags,
		});
	}
	return charges;
}

export interface Run {
	at: string;
	status: WatchStatus;
	action: ActionOutcome;
	unknown: string[];
	reads: number;
	proposedPause: string | null;
}

export interface ReplayOptions {
	from: string;
	until: string;
	everyMinutes?: number;
	mode?: 'report' | 'simulate';
	thresholds?: Thresholds;
	state?: WatchState;
	read?: (now: number) => Charge[];
	beforeRun?: (now: number, state: WatchState) => WatchState;
}

export function replay(
	world: BillingWorld,
	project: string,
	options: ReplayOptions,
): { runs: Run[]; state: WatchState } {
	const step = (options.everyMinutes ?? 15) * 60_000;
	let state = options.state ?? emptyState(project);
	const runs: Run[] = [];
	for (let now = Date.parse(options.from); now <= Date.parse(options.until); now += step) {
		if (options.beforeRun) state = options.beforeRun(now, state);
		const charges = options.read ? options.read(now) : recordedCharges(world, now);
		const verdict = assess(state, charges, now, options.mode ?? 'simulate', options.thresholds ?? PROPOSED_THRESHOLDS);
		state = verdict.next;
		runs.push({
			at: new Date(now).toISOString(),
			status: verdict.status,
			action: verdict.action,
			unknown: verdict.unknown,
			reads: 1,
			proposedPause: state.proposedPause?.project ?? null,
		});
	}
	return { runs, state };
}

export function spentBetween(profile: UseProfile, from: string, until: string): number {
	let sum = 0;
	for (let hour = Date.parse(from); hour < Date.parse(until); hour += HOUR) sum += profile(hour).usage;
	return sum;
}

export const steady =
	(usage: number, invocations: number): UseProfile =>
	() => ({ usage, invocations });

export function withSpike(base: UseProfile, from: string, until: string, factor: number): UseProfile {
	const start = Date.parse(from);
	const end = Date.parse(until);
	return (hour) => {
		const use = base(hour);
		return hour >= start && hour < end ? { usage: use.usage * factor, invocations: use.invocations * factor } : use;
	};
}
