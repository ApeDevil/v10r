import { ANONYMOUS_BUDGET_ID } from '#lib/server/ai/config.ts';
import { createLimiter, type Limiter } from '#lib/server/http/rate-limit.ts';
import type { Caller } from './caller';
import {
	type AdmissionRefusal,
	allowanceFor,
	isSeamBound,
	type RequestBound,
	type ResourceOperation,
} from './resource-allowances';

export type Admission =
	| { admitted: true; budgetId: string }
	| { admitted: false; reason: AdmissionRefusal; retryAfterMs?: number };

export type LimiterSource = (bound: RequestBound) => Limiter;

const limiters = new Map<string, Limiter>();

const sharedLimiter: LimiterSource = (bound) => {
	let limiter = limiters.get(bound.prefix);
	if (!limiter) {
		limiter = createLimiter(bound.prefix, bound.max, bound.window);
		limiters.set(bound.prefix, limiter);
	}
	return limiter;
};

const CLASS_KEY = 'all';

function countKey(bound: RequestBound, caller: Caller): string {
	if (bound.scope === 'address') return caller.addressKey;
	if (bound.scope === 'account') return caller.accountId ?? caller.addressKey;
	return CLASS_KEY;
}

/** Whose daily token budget a metered call of this caller is charged to. */
export function budgetIdFor(caller: Caller): string {
	return caller.accountId ?? ANONYMOUS_BUDGET_ID;
}

/**
 * The one door for a bounded operation: the caller's allowance, then its request bounds in
 * table order. A refusal stops the walk, so a refused address never spends the class's slot.
 */
export async function admitOperation(
	operation: ResourceOperation,
	caller: Caller,
	limiterFor: LimiterSource = sharedLimiter,
	now: () => number = Date.now,
): Promise<Admission> {
	const allowance = allowanceFor(operation, caller.callerClass);
	if (allowance.verdict === 'refused') return { admitted: false, reason: allowance.reason };
	if (allowance.verdict === 'bounded') {
		for (const bound of allowance.bounds.filter(isSeamBound)) {
			const { success, reset } = await limiterFor(bound).limit(countKey(bound, caller));
			if (!success) return { admitted: false, reason: 'exhausted', retryAfterMs: Math.max(0, reset - now()) };
		}
	}
	return { admitted: true, budgetId: budgetIdFor(caller) };
}
