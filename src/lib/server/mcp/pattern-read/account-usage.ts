import type { ReadableAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { accountDayCounter, PATTERN_READ_ALLOWANCE, type PatternReadAllowance } from './pattern-read-allowance.ts';

export interface PatternReadAccountUsage {
	used: number;
	limit: number;
	readAt: number;
}

export async function readPatternReadAccountUsage(
	ledger: ReadableAllowanceLedger,
	userId: string,
	now: number,
	allowance: PatternReadAllowance = PATTERN_READ_ALLOWANCE,
): Promise<PatternReadAccountUsage> {
	const counter = accountDayCounter(userId, allowance);
	const [used] = await ledger.used([counter], now);
	return { used, limit: counter.limit, readAt: now };
}
