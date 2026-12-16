import type { ReservePolicy } from './reserve-level';

/**
 * The Upstash command allowance. Off: its numbers are illustrative and unapproved. While on,
 * no reading source is approved either, so only the guard's quota refusal moves the level.
 */
export const REDIS_COMMAND_RESERVE: ReservePolicy = {
	enabled: false,
	enterEconomy: 0.8,
	enterRestricted: 1,
	enterEssential: 1.25,
	leaveMargin: 0.1,
	holdMs: 15 * 60_000,
	staleAfterMs: 60 * 60_000,
	unknownLevel: 'normal',
	minRateSpanMs: 60 * 60_000,
	rateMemoryMs: 7 * 24 * 60 * 60_000,
};
