import { describe, expect, it } from 'vitest';
import { nextPollDelay, POLL_FIRST_MS, POLL_LONGEST_MS, POLL_MAX_REQUESTS } from './cross-device-view.ts';

const TRANSFER_WINDOW_MS = 3 * 60 * 1000;

function requestsUntilExpiry(resetAfter: ReadonlySet<number>): number {
	let elapsed = 0;
	let delay: number | null = null;
	let requests = 0;
	while (requests < POLL_MAX_REQUESTS) {
		delay = nextPollDelay(delay);
		if (elapsed > TRANSFER_WINDOW_MS + POLL_LONGEST_MS) break;
		elapsed += delay;
		requests++;
		if (resetAfter.has(requests)) delay = null;
	}
	return requests;
}

describe('status polling', () => {
	it('starts fast, backs off to its longest delay and never exceeds it', () => {
		const delays: number[] = [];
		let delay: number | null = null;
		for (let i = 0; i < 10; i++) {
			delay = nextPollDelay(delay);
			delays.push(delay);
		}
		expect(delays[0]).toBe(POLL_FIRST_MS);
		expect(delays.every((d, i) => i === 0 || d >= delays[i - 1])).toBe(true);
		expect(Math.max(...delays)).toBe(POLL_LONGEST_MS);
	});

	it('bounds the requests of one open transfer, with a fast restart at each stage change', () => {
		const quiet = requestsUntilExpiry(new Set());
		let worst = quiet;
		for (let first = 1; first < 45; first++) {
			for (let second = first + 1; second < 45; second++) {
				worst = Math.max(worst, requestsUntilExpiry(new Set([first, second])));
			}
		}
		expect(quiet).toBe(40);
		expect(worst).toBe(45);
		expect(worst).toBeLessThan(POLL_MAX_REQUESTS);
		expect(worst).toBeLessThan(TRANSFER_WINDOW_MS / 2500);
	});
});
