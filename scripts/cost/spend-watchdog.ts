/**
 * Spend watchdog: pause every project of the team when on-demand spend passes a limit.
 *
 * A second stop that does not depend on Vercel's Spend Management, which did not pause anything
 * in December 2026 although it was set to (docs/stack/ops/cost-safety.md). It reads the team's
 * billing charges, adds up what was billed beyond the plan fee in the current billing period,
 * and pauses the projects when that passes the limit. It never unpauses: restoring a project is
 * a person's decision.
 *
 * Run it from a scheduler on a machine that has VERCEL_TOKEN (cron on maki, every 15 minutes):
 *
 *   bun run scripts/cost/spend-watchdog.ts --team <team id> --limit 5 [--pause]
 *
 * Without `--pause` it only reports. The charges it reads are the ones Vercel has already
 * recorded, so it stops a runaway within its interval plus Vercel's recording delay, not at once.
 */

export interface Charge {
	BilledCost: number | null;
	ServiceName: string;
	BillingPeriodStart: string;
}

/** What was billed on top of the subscription itself. */
export function onDemandSpend(charges: readonly Charge[], planServices: readonly string[] = ['Pro']): number {
	return charges
		.filter((charge) => !planServices.includes(charge.ServiceName))
		.reduce((sum, charge) => sum + (charge.BilledCost ?? 0), 0);
}

const API = 'https://api.vercel.com';

function flag(name: string): string | undefined {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? undefined : process.argv[at + 1];
}

async function api(path: string, token: string, init: RequestInit = {}): Promise<Response> {
	const response = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}` } });
	if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path.split('?')[0]} answered ${response.status}`);
	return response;
}

/** The charges endpoint streams one JSON record per line. */
async function charges(team: string, from: Date, to: Date, token: string): Promise<Charge[]> {
	const query = new URLSearchParams({ teamId: team, from: from.toISOString(), to: to.toISOString() });
	const text = await (await api(`/v1/billing/charges?${query}`, token)).text();
	return text
		.split('\n')
		.filter((line) => line.trim().startsWith('{'))
		.map((line) => JSON.parse(line) as Charge);
}

if (import.meta.main) {
	const token = process.env.VERCEL_TOKEN;
	const team = flag('team');
	const limit = Number(flag('limit'));
	if (!token || !team || !Number.isFinite(limit)) {
		console.error('usage: VERCEL_TOKEN=… spend-watchdog.ts --team <team id> --limit <usd> [--pause]');
		process.exit(2);
	}
	// Charges are recorded per day, and a range that ends inside a day leaves that day out: a run
	// at 17:41 on 5 December 2026 reported $80.15 while the day's own $4.78 was already recorded.
	// A day ahead takes the running day in.
	const until = new Date(Date.now() + 86_400_000);
	// Two days back is enough to learn when the billing period began; then read the period.
	const recent = await charges(team, new Date(until.getTime() - 3 * 86_400_000), until, token);
	const periodStart = recent
		.map((charge) => charge.BillingPeriodStart)
		.sort()
		.at(-1);
	const period = periodStart ? await charges(team, new Date(periodStart), until, token) : recent;
	const spent = onDemandSpend(period.filter((charge) => charge.BillingPeriodStart === periodStart));
	console.log(
		`[spend-watchdog] on-demand spend since ${periodStart ?? 'two days ago'}: $${spent.toFixed(2)} (limit $${limit})`,
	);
	if (spent <= limit) process.exit(0);

	const { projects } = (await (await api(`/v10/projects?teamId=${team}&limit=100`, token)).json()) as {
		projects: { id: string; name: string }[];
	};
	for (const project of projects) {
		if (!process.argv.includes('--pause')) {
			console.log(`[spend-watchdog] over the limit: would pause ${project.name}`);
			continue;
		}
		await api(`/v1/projects/${project.id}/pause?teamId=${team}`, token, { method: 'POST' });
		console.log(`[spend-watchdog] paused ${project.name}`);
	}
	process.exit(1);
}
