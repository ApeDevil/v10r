export const PATTERN_READ_SERVICE = {
	id: 'patterns',
	name: 'Pattern MCP',
	path: '/api/mcp/patterns',
	scope: 'mcp:patterns:read',
} as const;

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
