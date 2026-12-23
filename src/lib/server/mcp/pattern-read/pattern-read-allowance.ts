import type { AllowanceCounter } from '#lib/server/http/allowance-ledger.ts';

export const PATTERN_READ_ALLOWANCE = {
	perAddressPerMinute: 60,
	perClientPerDay: 500,
	perAccountPerMinute: 30,
	perAccountPerDay: 1_000,
	sitePerDay: 10_000,
	inFlightPerInstance: 8,
	inFlightPerAccount: 2,
	resetJitterMs: 30_000,
	callWeight: 1,
} as const;

export type PatternReadAllowance = { readonly [K in keyof typeof PATTERN_READ_ALLOWANCE]: number };

export function accountDayCounter(userId: string, allowance: PatternReadAllowance): AllowanceCounter {
	return {
		name: 'account',
		key: `mcp-patterns:account:${userId}:day`,
		limit: allowance.perAccountPerDay,
		windowMs: 86_400_000,
	};
}
