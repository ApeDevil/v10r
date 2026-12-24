/**
 * Capacity evidence: what kind of support a capacity number has, and the dated provider
 * allowances the reference architectures and capacity transitions read.
 *
 * `CapacityEvidenceKind` is not `EvidenceKind`: an evidence kind says how a *decision* is
 * supported (a reference implementation, an external study); a capacity evidence kind says where
 * a *number* came from, and the Scale-Appropriate Architecture program keeps five of them apart
 * (observed in production, measured locally, documented by a provider, modelled here, theoretical)
 * plus `unknown`, which is never filled in by a guess.
 *
 * Allowances are quotas, not prices: money stays with the one Cost-Efficient Design price list
 * (`src/lib/ced/prices.json`). Every allowance names its source page and the date it was read; a
 * provider can change any of them without notice.
 */

export const CAPACITY_EVIDENCE_KINDS = [
	'observed',
	'measured',
	'documented',
	'modelled',
	'theoretical',
	'unknown',
] as const;
export type CapacityEvidenceKind = (typeof CAPACITY_EVIDENCE_KINDS)[number];

export const CAPACITY_EVIDENCE_LABELS: Record<CapacityEvidenceKind, string> = {
	observed: 'Observed (read-only, production or provider account)',
	measured: 'Measured (bounded local experiment)',
	documented: 'Documented (provider page, dated)',
	modelled: 'Modelled (derived from the others, assumptions stated)',
	theoretical: 'Theoretical (a law or physical bound)',
	unknown: 'Unknown (missing evidence, not guessed)',
};

/**
 * What crossing an allowance does to readers, as a class the capacity model can act on:
 * `billed` (served, paid on demand), `cut-off` (the one unit of work is stopped), `suspended`
 * (the resource is gone until the period resets), `refused` (new requests are turned away until
 * the window resets), `degraded` (served by a weaker fallback). The text stays in `whenSpent`.
 */
export const ALLOWANCE_CONSEQUENCES = ['billed', 'cut-off', 'suspended', 'refused', 'degraded'] as const;
export type AllowanceConsequence = (typeof ALLOWANCE_CONSEQUENCES)[number];

export interface ProviderAllowance {
	id: string;
	/** What is counted, in its own unit. */
	resource: string;
	amount: number;
	unit: string;
	/** Who the allowance is shared by: a project, an account, a team. */
	scope: string;
	/** What happens when it is spent. */
	whenSpent: string;
	consequence: AllowanceConsequence;
	kind: CapacityEvidenceKind;
	source: string;
	checked: string;
}

/**
 * The allowances in force for current Velociraptor, as read on 2026-12-23.
 * Plan facts, not targets: crossing one is a cost or a failure mode, never proof of success.
 */
export const PROVIDER_ALLOWANCES = [
	{
		id: 'vercel-cdn-requests',
		resource: 'CDN requests (Flat Rate CDN, Vercel Pro)',
		amount: 1_000_000,
		unit: 'requests/month',
		scope: 'team',
		whenSpent: 'billed on demand at the CDN request price; nothing fails',
		consequence: 'billed',
		kind: 'documented',
		source: 'https://vercel.com/docs/plans/pro-plan',
		checked: '2026-12-23',
	},
	{
		id: 'vercel-transfer',
		resource: 'Data transfer (Flat Rate CDN, Vercel Pro)',
		amount: 1_000,
		unit: 'GB/month',
		scope: 'team',
		whenSpent: 'billed on demand; nothing fails',
		consequence: 'billed',
		kind: 'documented',
		source: 'https://vercel.com/docs/plans/pro-plan',
		checked: '2026-12-23',
	},
	{
		id: 'vercel-usage-credit',
		resource: 'Usage credit included in the Pro fee',
		amount: 20,
		unit: 'USD/month',
		scope: 'team (shared by five projects)',
		whenSpent: 'usage billed on demand; no hard stop configured in this repository',
		consequence: 'billed',
		kind: 'documented',
		source: 'https://vercel.com/docs/plans/pro-plan',
		checked: '2026-12-23',
	},
	{
		id: 'vercel-function-duration',
		resource: 'Function maximum duration (Pro, without the 1,800 s beta)',
		amount: 800,
		unit: 'seconds per invocation',
		scope: 'invocation',
		whenSpent: 'the invocation is cut off',
		consequence: 'cut-off',
		kind: 'documented',
		source: 'https://vercel.com/docs/functions/configuring-functions/duration',
		checked: '2026-12-23',
	},
	{
		id: 'neon-free-compute',
		resource: 'Neon Free compute',
		amount: 100,
		unit: 'CU-hours/month',
		scope: 'project',
		whenSpent: 'compute suspended until the next period; every database-backed path fails (SQLSTATE 53000)',
		consequence: 'suspended',
		kind: 'documented',
		source: 'https://neon.com/docs/introduction/plans',
		checked: '2026-12-23',
	},
	{
		id: 'neon-free-storage',
		resource: 'Neon Free storage',
		amount: 1,
		unit: 'GB',
		scope: 'project',
		whenSpent: 'writes refused',
		consequence: 'refused',
		kind: 'documented',
		source: 'https://neon.com/docs/introduction/plans',
		checked: '2026-12-23',
	},
	{
		id: 'upstash-free-commands',
		resource: 'Upstash Redis Free commands',
		amount: 500_000,
		unit: 'commands/month',
		scope: 'database',
		whenSpent: 'observed: commands refused; v10r limiters fall back to per-instance counting',
		consequence: 'degraded',
		kind: 'observed',
		source: 'https://upstash.com/docs/redis/overall/billing',
		checked: '2026-12-23',
	},
	{
		id: 'r2-free-storage',
		resource: 'Cloudflare R2 Free storage',
		amount: 10,
		unit: 'GB-month',
		scope: 'account (shared with another project)',
		whenSpent: 'billed by Cloudflare',
		consequence: 'billed',
		kind: 'documented',
		source: 'https://developers.cloudflare.com/r2/pricing/',
		checked: '2026-12-23',
	},
	{
		id: 'groq-free-tokens',
		resource: 'Groq free tier tokens (gpt-oss-120b)',
		amount: 200_000,
		unit: 'tokens/day',
		scope: 'organisation',
		whenSpent: 'requests refused with 429 until the window resets',
		consequence: 'refused',
		kind: 'documented',
		source: 'https://console.groq.com/docs/rate-limits',
		checked: '2026-12-23',
	},
] as const satisfies readonly ProviderAllowance[];

export type ProviderAllowanceId = (typeof PROVIDER_ALLOWANCES)[number]['id'];

export function providerAllowance(id: ProviderAllowanceId): ProviderAllowance {
	const found = PROVIDER_ALLOWANCES.find((allowance) => allowance.id === id);
	if (!found) throw new Error(`No provider allowance "${id}"`);
	return found;
}

/** Neon's scale-to-zero facts used by the duty-cycle model (documented, Free plan: not configurable). */
export const SCALE_TO_ZERO = {
	/** Minutes of no query after which the compute suspends. */
	idleMinutes: 5,
	/** The smallest compute size, in CU, which is what an idle-but-awake compute is billed at. */
	minimumCu: 0.25,
	kind: 'documented' as CapacityEvidenceKind,
	source: 'https://neon.com/docs/introduction/plans',
	checked: '2026-12-23',
};

/** Average hours in a month (8,766 / 12, rounded). December has 744. */
export const HOURS_PER_MONTH = 730;
