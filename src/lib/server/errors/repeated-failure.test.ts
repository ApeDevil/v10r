import { afterEach, describe, expect, it, vi } from 'vitest';
import { logRepeatedFailure, REPEATED_FAILURE_INTERVAL_MS, resetRepeatedFailures } from './repeated-failure.ts';

describe('logRepeatedFailure', () => {
	afterEach(() => {
		resetRepeatedFailures();
		vi.restoreAllMocks();
	});

	it('logs a channel once per interval and reports what it held back', () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		const describe = vi.fn(() => '[x] down');
		expect(logRepeatedFailure('x', describe, 0)).toBe(true);
		for (let i = 1; i <= 500; i++) expect(logRepeatedFailure('x', describe, i)).toBe(false);
		expect(log).toHaveBeenCalledTimes(1);
		// A suppressed failure does not even build its line.
		expect(describe).toHaveBeenCalledTimes(1);
		expect(logRepeatedFailure('x', describe, REPEATED_FAILURE_INTERVAL_MS)).toBe(true);
		expect(log).toHaveBeenLastCalledWith('[x] down (500 more since the last line)');
	});

	it('keeps channels apart', () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		logRepeatedFailure('a', () => 'a', 0);
		logRepeatedFailure('b', () => 'b', 0);
		expect(log).toHaveBeenCalledTimes(2);
	});
});
