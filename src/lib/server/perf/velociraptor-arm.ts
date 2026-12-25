import { DeadlineExceededError, startDeadline } from '#lib/server/http/deadline.ts';
import { defineBreaker, defineBulkhead, ResilienceError, retryWithin } from '#lib/server/resilience/index.ts';
import type { ResilienceArm } from './external-comparison';

export const velociraptorArm: ResilienceArm = {
	pool({ concurrent, queued }) {
		const bulkhead = defineBulkhead({ name: 'comparison', maxConcurrent: concurrent, maxQueued: queued });
		return (work, signal) => bulkhead.run(work, signal);
	},

	circuit({ consecutiveFailures, openForMs }) {
		const breaker = defineBreaker({
			name: 'comparison',
			openForSeconds: openForMs / 1000,
			failureThreshold: consecutiveFailures,
			failureWindowSeconds: 30,
		});
		const subject = crypto.randomUUID();
		return async (work) => {
			if (await breaker.isOpen(subject)) throw new ResilienceError('breaker_open', 'comparison is open');
			try {
				const answer = await work();
				await breaker.recordSuccess(subject);
				return answer;
			} catch (error) {
				await breaker.recordFailure(subject);
				throw error;
			}
		};
	},

	timeLimit: (ms) => (work) => startDeadline(ms).run(work),

	retryWithinBudget: ({ budgetMs, totalAttempts, attemptMaxMs, baseDelayMs, maxDelayMs }) => {
		const policy = { attempts: totalAttempts, attemptMaxMs, baseDelayMs, maxDelayMs };
		return (work) => retryWithin(startDeadline(budgetMs), policy, work);
	},

	refusalOf(error) {
		if (error instanceof DeadlineExceededError) return 'timed-out';
		if (!(error instanceof ResilienceError)) return null;
		return error.kind === 'bulkhead_full' ? 'pool-full' : 'circuit-open';
	},
};
