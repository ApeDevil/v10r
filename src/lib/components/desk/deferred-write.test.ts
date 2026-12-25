import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeferredWrite } from './deferred-write';

const KEY = 'desk';
const store = new Map<string, string>();
let value = 'first';
const write = vi.fn(() => void store.set(KEY, value));

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null });
	store.clear();
	write.mockClear();
	value = 'first';
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('a deferred write', () => {
	it('stores the newest value at a flush inside the delay, and not again afterwards', () => {
		const deferred = createDeferredWrite(KEY, write);
		deferred.schedule();
		value = 'latest';
		deferred.flush();
		expect(store.get(KEY)).toBe('latest');
		vi.advanceTimersByTime(1000);
		deferred.flush();
		expect(write).toHaveBeenCalledTimes(1);
	});

	it('leaves a newer value of another tab alone when nothing is scheduled', () => {
		const deferred = createDeferredWrite(KEY, write);
		deferred.schedule();
		vi.advanceTimersByTime(300);
		store.set(KEY, 'other tab');
		deferred.flush();
		expect(store.get(KEY)).toBe('other tab');
	});

	it('does not bring back a key that a reset or a sign-out cleared', () => {
		store.set(KEY, 'before');
		const deferred = createDeferredWrite(KEY, write);
		deferred.schedule();
		store.clear();
		deferred.flush();
		vi.advanceTimersByTime(1000);
		expect(store.has(KEY)).toBe(false);
	});

	it('writes again after a flush when something changes', () => {
		const deferred = createDeferredWrite(KEY, write);
		deferred.schedule();
		deferred.flush();
		value = 'second';
		deferred.schedule();
		vi.advanceTimersByTime(300);
		expect(store.get(KEY)).toBe('second');
	});
});
