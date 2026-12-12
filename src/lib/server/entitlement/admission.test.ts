import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/http/rate-limit.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/http/rate-limit.ts')>();
	return {
		...original,
		createLimiter: (_prefix: string, max: number, window: Parameters<typeof original.createLocalLimiter>[1]) =>
			original.createLocalLimiter(max, window),
	};
});

import { createLocalLimiter, type Limiter } from '#lib/server/http/rate-limit.ts';
import { type Admission, admitOperation, type LimiterSource } from './admission';
import type { Caller } from './caller';
import type { RequestBound } from './resource-allowances';

const NOW = 1_000_000;

function localLimiters(): { source: LimiterSource; counted: string[] } {
	const byPrefix = new Map<string, Limiter>();
	const counted: string[] = [];
	const source: LimiterSource = (bound: RequestBound) => {
		let limiter = byPrefix.get(bound.prefix);
		if (!limiter) {
			const inner = createLocalLimiter(bound.max, bound.window);
			limiter = {
				limit: (id) => {
					counted.push(`${bound.prefix}:${id}`);
					return inner.limit(id);
				},
				peek: inner.peek,
			};
			byPrefix.set(bound.prefix, limiter);
		}
		return limiter;
	};
	return { source, counted };
}

const caller = (callerClass: Caller['callerClass'], accountId: string | null, address = 'ip:a'): Caller => ({
	callerClass,
	accountId,
	addressKey: address,
});

async function runs(times: number, run: () => Promise<Admission>): Promise<Admission[]> {
	const results: Admission[] = [];
	for (let i = 0; i < times; i++) results.push(await run());
	return results;
}

describe('admitOperation — model-inference-showcase', () => {
	it('admits a public caller and charges the shared anonymous budget', async () => {
		const { source, counted } = localLimiters();
		const admission = await admitOperation('model-inference-showcase', caller('public', null), source);
		expect(admission).toEqual({ admitted: true, budgetId: 'anonymous' });
		expect(counted).toEqual(['rl:cycle-ai:ip:a', 'rl:cycle-ai:anonymous:all']);
	});

	it('refuses a crawler before any count is spent', async () => {
		const { source, counted } = localLimiters();
		expect(await admitOperation('model-inference-showcase', caller('crawler', null), source)).toEqual({
			admitted: false,
			reason: 'crawler',
		});
		expect(counted).toEqual([]);
	});

	it('admits a registered caller on its own account, outside the shared public count', async () => {
		const { source, counted } = localLimiters();
		const admission = await admitOperation('model-inference-showcase', caller('registered', 'user-a'), source);
		expect(admission).toEqual({ admitted: true, budgetId: 'user-a' });
		expect(counted).toEqual(['rl:cycle-ai:ip:a']);
	});

	it('refuses a suspended account', async () => {
		const { source } = localLimiters();
		expect(await admitOperation('model-inference-showcase', caller('suspended', 'user-a'), source)).toMatchObject({
			admitted: false,
			reason: 'suspended',
		});
	});

	it('refuses an exhausted address with a retry time, and spends no shared slot for it', async () => {
		const { source, counted } = localLimiters();
		const results = await runs(6, () =>
			admitOperation('model-inference-showcase', caller('public', null), source, () => NOW),
		);
		expect(results.slice(0, 5).every((r) => r.admitted)).toBe(true);
		const refused = results[5];
		expect(refused).toMatchObject({ admitted: false, reason: 'exhausted' });
		expect(refused.admitted === false && typeof refused.retryAfterMs).toBe('number');
		expect(counted.filter((key) => key.startsWith('rl:cycle-ai:anonymous:'))).toHaveLength(5);
	});

	it('exhausts the public class across addresses while registered callers keep running', async () => {
		const { source } = localLimiters();
		let address = 0;
		const publicRuns = await runs(61, () => {
			address += 1;
			return admitOperation('model-inference-showcase', caller('public', null, `ip:${address}`), source);
		});
		expect(publicRuns.filter((r) => r.admitted)).toHaveLength(60);
		expect(publicRuns[60]).toMatchObject({ admitted: false, reason: 'exhausted' });
		expect(await admitOperation('model-inference-showcase', caller('registered', 'user-a', 'ip:z'), source)).toEqual({
			admitted: true,
			budgetId: 'user-a',
		});
	});
});

describe('admitOperation — other operations', () => {
	it('keeps public reading open for every class, crawlers included, with no count', async () => {
		const { source, counted } = localLimiters();
		for (const callerClass of ['crawler', 'public', 'registered', 'suspended'] as const) {
			expect(await admitOperation('public-reading', caller(callerClass, null), source)).toMatchObject({
				admitted: true,
			});
		}
		expect(counted).toEqual([]);
	});

	it('requires an account for an assistant conversation', async () => {
		const { source } = localLimiters();
		expect(await admitOperation('assistant-conversation', caller('public', null), source)).toEqual({
			admitted: false,
			reason: 'account_required',
		});
	});

	it('runs its own default limiters when no source is given', async () => {
		const first = await admitOperation('model-inference-showcase', caller('public', null, 'ip:default'));
		expect(first).toEqual({ admitted: true, budgetId: 'anonymous' });
	});
});
