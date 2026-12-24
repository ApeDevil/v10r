import {
	BrokenCircuitError,
	BulkheadRejectedError,
	bulkhead,
	ConsecutiveBreaker,
	circuitBreaker,
	ExponentialBackoff,
	fullJitterGenerator,
	handleAll,
	handleWhen,
	retry,
	TaskCancelledError,
	TimeoutStrategy,
	timeout,
	wrap,
} from 'cockatiel';
import type { ResilienceArm } from '../../../src/lib/server/perf/external-comparison.ts';

const timeLimitOf = (ms: number) => timeout(ms, { strategy: TimeoutStrategy.Aggressive, abortOnReturn: false });

const isRefusal = (error: unknown) => error instanceof BulkheadRejectedError || error instanceof BrokenCircuitError;

export const cockatielArm: ResilienceArm = {
	pool({ concurrent, queued }) {
		const policy = bulkhead(concurrent, queued);
		return (work, signal) => policy.execute((context) => work(context.signal), signal);
	},

	circuit({ consecutiveFailures, openForMs }) {
		const policy = circuitBreaker(handleAll, {
			halfOpenAfter: openForMs,
			breaker: new ConsecutiveBreaker(consecutiveFailures),
		});
		return (work) => policy.execute((context) => work(context.signal));
	},

	timeLimit(ms) {
		const policy = timeLimitOf(ms);
		return (work) => policy.execute((context) => work(context.signal));
	},

	retryWithinBudget({ budgetMs, totalAttempts, attemptMaxMs, baseDelayMs, maxDelayMs }) {
		const policy = wrap(
			timeLimitOf(budgetMs),
			retry(
				handleWhen((error) => !isRefusal(error)),
				{
					maxAttempts: totalAttempts - 1,
					backoff: new ExponentialBackoff({
						generator: fullJitterGenerator,
						initialDelay: baseDelayMs,
						maxDelay: maxDelayMs,
					}),
				},
			),
			timeLimitOf(attemptMaxMs),
		);
		return (work) => policy.execute((context) => work(context.signal));
	},

	refusalOf(error) {
		if (error instanceof TaskCancelledError) return 'timed-out';
		if (error instanceof BulkheadRejectedError) return 'pool-full';
		return error instanceof BrokenCircuitError ? 'circuit-open' : null;
	},
};
