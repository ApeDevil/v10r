import { describe, expect, it } from 'vitest';
import { syntheticHistory } from './synthetic-event.ts';

describe('syntheticHistory', () => {
	it('fills the last ten minutes, newest first, with as many events as the minutes count', () => {
		const now = Date.UTC(2026, 0, 1);
		const { events, minuteBuckets } = syntheticHistory(now, () => 0);
		const minutesAgo = events.map((event) => (now - Date.parse(event.timestamp)) / 60_000);
		expect(minuteBuckets).toHaveLength(10);
		expect(events).toHaveLength(minuteBuckets.reduce((sum, count) => sum + count, 0));
		expect(minutesAgo).toEqual([...minutesAgo].sort((a, b) => a - b));
		expect(minutesAgo[0]).toBeGreaterThan(0);
		expect(minutesAgo.at(-1)).toBeLessThan(10);
		minuteBuckets.forEach((count, minute) => {
			const start = minuteBuckets.length - 1 - minute;
			expect(minutesAgo.filter((ago) => ago >= start && ago < start + 1)).toHaveLength(count);
		});
	});
});
