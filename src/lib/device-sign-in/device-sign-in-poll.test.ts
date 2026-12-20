import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	nextStatusCheckDelay,
	STATUS_CHECK_LONGEST_MS,
	STATUS_CHECK_MAX_REQUESTS,
	statusChecks,
} from './device-sign-in-poll.ts';

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

describe('status checks on the requesting browser', () => {
	it('back off to a longest delay', () => {
		let delay: number | null = null;
		const seen: number[] = [];
		for (let step = 0; step < 8; step++) {
			delay = nextStatusCheckDelay(delay);
			seen.push(delay);
		}
		expect(seen[0]).toBe(1000);
		expect(Math.max(...seen)).toBe(STATUS_CHECK_LONGEST_MS);
	});

	it('stop at a final stage', async () => {
		const check = vi.fn(async () => 'stop' as const);
		const checks = statusChecks();
		checks.follow(check, inMinutes(5));
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check).toHaveBeenCalledTimes(1);
		expect(checks.active).toBe(false);
	});

	it('stop at expiry and say so, within the request budget', async () => {
		const timedOut = vi.fn();
		const check = vi.fn(async () => 'unchanged' as const);
		const checks = statusChecks(timedOut);
		checks.follow(check, inMinutes(5));
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(timedOut).toHaveBeenCalledTimes(1);
		expect(checks.active).toBe(false);
		expect(check.mock.calls.length).toBeLessThanOrEqual(STATUS_CHECK_MAX_REQUESTS);
		expect(check.mock.calls.length).toBeGreaterThan(50);
	});

	it('make no request while the page is hidden, and resume when it shows again', async () => {
		const check = vi.fn(async () => 'unchanged' as const);
		const checks = statusChecks();
		checks.follow(check, inMinutes(5));
		await vi.advanceTimersByTimeAsync(1000);
		checks.pause();
		const before = check.mock.calls.length;
		await vi.advanceTimersByTimeAsync(120_000);
		expect(check.mock.calls.length).toBe(before);
		checks.resume();
		await vi.advanceTimersByTimeAsync(1000);
		expect(check.mock.calls.length).toBe(before + 1);
		checks.stop();
	});

	it('stop on cancel, so a late answer changes nothing', async () => {
		let release: (step: 'changed') => void = () => {};
		const check = vi.fn(() => new Promise<'changed'>((resolve) => (release = resolve)));
		const checks = statusChecks();
		checks.follow(check, inMinutes(5));
		await vi.advanceTimersByTimeAsync(1000);
		checks.stop();
		release('changed');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(check).toHaveBeenCalledTimes(1);
	});
});
