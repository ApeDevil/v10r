import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createToastState } from './toast.svelte';

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

const messages = (toast: ReturnType<typeof createToastState>) => toast.items.map((t) => t.message);

describe('toast lifetime', () => {
	it('never expires a toast that has not been on screen', () => {
		const toast = createToastState();
		const shown = toast.success('shown', 1000);
		toast.error('waiting behind the visible stack', 1000);
		toast.countDown(shown);
		vi.advanceTimersByTime(60_000);
		expect(messages(toast)).toEqual(['waiting behind the visible stack']);
	});

	it('stops the clock while the reader is on it, then gives the full time again', () => {
		const toast = createToastState();
		const id = toast.show({ message: 'Deleted', duration: 1000, action: { label: 'Undo', onclick: () => {} } });
		toast.countDown(id);
		vi.advanceTimersByTime(900);
		toast.hold(id);
		vi.advanceTimersByTime(60_000);
		expect(messages(toast)).toEqual(['Deleted']);
		toast.countDown(id);
		vi.advanceTimersByTime(999);
		expect(messages(toast)).toEqual(['Deleted']);
		vi.advanceTimersByTime(1);
		expect(messages(toast)).toEqual([]);
	});

	it('keeps a persistent toast until it is removed, and leaves no timer behind', () => {
		const toast = createToastState();
		const persistent = toast.error('stays', 0);
		const timed = toast.info('goes', 1000);
		toast.countDown(persistent);
		toast.countDown(timed);
		toast.remove(timed);
		expect(vi.getTimerCount()).toBe(0);
		vi.advanceTimersByTime(60_000);
		expect(messages(toast)).toEqual(['stays']);
		toast.remove(persistent);
		expect(messages(toast)).toEqual([]);
	});
});
