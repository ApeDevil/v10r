import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { preloadCode, preloadData } from '$app/navigation';
import { match } from '$app/paths';
import { type PreloadIntent, preloadAttributes, preloadNow, preloadOnIdle } from './preload';

vi.mock('$app/navigation', () => ({ preloadCode: vi.fn(), preloadData: vi.fn() }));
vi.mock('$app/paths', () => ({
	match: vi.fn(async (href: string) => (href === '/nowhere' ? null : { id: `/[[locale=locale]]${href}`, params: {} })),
}));

const code = vi.mocked(preloadCode);
const data = vi.mocked(preloadData);

const INTENTS: PreloadIntent[] = ['none', 'code', 'data', 'code-data', 'idle'];

describe('preloadAttributes', () => {
	it('covers every intent', () => {
		for (const intent of INTENTS) {
			const attrs = preloadAttributes(intent);
			expect(attrs['data-sveltekit-preload-data']).toBeDefined();
			expect(attrs['data-sveltekit-preload-code']).toBeDefined();
		}
	});

	it('never fetches DATA merely because a link entered the viewport', () => {
		for (const intent of INTENTS) {
			expect(preloadAttributes(intent)['data-sveltekit-preload-data']).not.toBe('viewport');
		}
	});

	it('turns everything off for `none`', () => {
		expect(preloadAttributes('none')).toEqual({
			'data-sveltekit-preload-data': 'false',
			'data-sveltekit-preload-code': 'false',
		});
	});

	it('warms code without touching the server for `code`', () => {
		const attrs = preloadAttributes('code');
		expect(attrs['data-sveltekit-preload-code']).toBe('viewport');
		expect(attrs['data-sveltekit-preload-data']).toBe('false');
	});
});

describe('preloadNow', () => {
	beforeEach(() => {
		code.mockReset().mockResolvedValue(undefined);
		data.mockReset().mockResolvedValue({ type: 'loaded', status: 200, data: {} });
	});

	it('does nothing at all for `none`', async () => {
		await preloadNow('/x', 'none');
		expect(code).not.toHaveBeenCalled();
		expect(data).not.toHaveBeenCalled();
	});

	it('loads only the chunk for `code`', async () => {
		await preloadNow('/x', 'code');
		expect(code).toHaveBeenCalledWith('/[[locale=locale]]/x');
		expect(data).not.toHaveBeenCalled();
	});

	it('loads data (which brings the code with it) for `code-data`', async () => {
		await preloadNow('/x', 'code-data');
		expect(data).toHaveBeenCalledWith('/x');
		expect(code).not.toHaveBeenCalled();
	});

	it('preloads no code for an href that names no route', async () => {
		await preloadNow('/nowhere', 'code');
		expect(code).not.toHaveBeenCalled();
	});

	it('swallows a failed guess — speculation is never load-bearing', async () => {
		data.mockRejectedValue(new Error('offline'));
		await expect(preloadNow('/x', 'data')).resolves.toBeUndefined();
	});

	it('swallows a failed route lookup and a failed chunk', async () => {
		vi.mocked(match).mockRejectedValueOnce(new Error('no manifest'));
		await expect(preloadNow('/x', 'code')).resolves.toBeUndefined();
		code.mockRejectedValue(new Error('chunk gone after a deploy'));
		await expect(preloadNow('/x', 'code')).resolves.toBeUndefined();
	});
});

describe('preloadOnIdle', () => {
	beforeEach(() => {
		code.mockReset().mockResolvedValue(undefined);
	});

	afterEach(() => {
		Reflect.deleteProperty(globalThis, 'window');
	});

	const idleCallbacks = { cancelled: 0 };

	/** Node has no `window`; these tests supply the narrow slice this module touches. */
	function installWindow(withIdleCallback: boolean, saveData?: boolean): void {
		const fake: Record<string, unknown> = {
			setTimeout: globalThis.setTimeout.bind(globalThis),
			clearTimeout: globalThis.clearTimeout.bind(globalThis),
			navigator: saveData === undefined ? {} : { connection: { saveData } },
		};
		if (withIdleCallback) {
			fake.requestIdleCallback = (cb: () => void) => globalThis.setTimeout(cb, 0) as unknown as number;
			fake.cancelIdleCallback = (handle: number) => {
				idleCallbacks.cancelled++;
				globalThis.clearTimeout(handle);
			};
		}
		Object.defineProperty(globalThis, 'window', { value: fake, configurable: true, writable: true });
	}

	it('does nothing under SSR, where there is no idle to wait for', () => {
		expect(globalThis.window).toBeUndefined();
		expect(() => preloadOnIdle('/x', 'code')()).not.toThrow();
		expect(code).not.toHaveBeenCalled();
	});

	it('returns a no-op canceller for `none`', () => {
		installWindow(true);
		expect(() => preloadOnIdle('/x', 'none')()).not.toThrow();
		expect(code).not.toHaveBeenCalled();
	});

	it('preloads once the browser reports idle', async () => {
		vi.useFakeTimers();
		installWindow(true);

		preloadOnIdle('/x', 'code');
		expect(code).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(code).toHaveBeenCalledWith('/[[locale=locale]]/x');
		vi.useRealTimers();
	});

	it('falls back to a timer where requestIdleCallback is missing (Safari)', async () => {
		vi.useFakeTimers();
		installWindow(false);

		preloadOnIdle('/x', 'code');
		expect(code).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1500);

		expect(code).toHaveBeenCalledWith('/[[locale=locale]]/x');
		vi.useRealTimers();
	});

	it.each([
		['idle callback', true],
		['timer', false],
	])('cancels the scheduled %s so a navigation away leaves nothing behind', async (_kind, withIdleCallback) => {
		vi.useFakeTimers();
		installWindow(withIdleCallback);
		idleCallbacks.cancelled = 0;

		preloadOnIdle('/x', 'code')();
		await vi.advanceTimersByTimeAsync(5000);

		expect(code).not.toHaveBeenCalled();
		expect(idleCallbacks.cancelled).toBe(withIdleCallback ? 1 : 0);
		vi.useRealTimers();
	});

	it('spends nothing on a guess when the visitor asked to save data', async () => {
		vi.useFakeTimers();
		installWindow(true, true);
		preloadOnIdle('/x', 'code');
		await vi.advanceTimersByTimeAsync(5000);
		expect(code).not.toHaveBeenCalled();

		installWindow(true, false);
		preloadOnIdle('/x', 'code');
		await vi.advanceTimersByTimeAsync(5000);
		expect(code).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
});
