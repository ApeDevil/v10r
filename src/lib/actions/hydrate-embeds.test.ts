import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmbedDescriptor } from '#lib/server/blog/types.ts';
import { hydrateEmbeds } from './hydrate-embeds';

const { load, mount, unmount } = vi.hoisted(() => ({
	load: vi.fn(),
	mount: vi.fn((_component: unknown, options: { target: unknown }) => ({ on: options.target })),
	unmount: vi.fn(),
}));
vi.mock('#lib/components/blog/embeds/registry.ts', () => ({ embedRegistry: { scene: load } }));
vi.mock('svelte', () => ({ mount, unmount }));

let scroll: (visible: Record<string, boolean>) => void;

class ScrolledObserver {
	#seen: Element[] = [];
	constructor(callback: IntersectionObserverCallback) {
		scroll = (visible) =>
			callback(
				this.#seen
					.filter((el) => (el.getAttribute('data-embed-id') ?? '') in visible)
					.map((target) => ({
						target,
						isIntersecting: visible[target.getAttribute('data-embed-id') ?? ''],
					})) as IntersectionObserverEntry[],
				this as unknown as IntersectionObserver,
			);
	}
	observe(el: Element): void {
		this.#seen.push(el);
	}
	disconnect(): void {
		this.#seen = [];
	}
}

const placeholder = (id: string) => ({
	style: {},
	textContent: '',
	getAttribute: () => id,
	setAttribute: vi.fn(),
	removeAttribute: vi.fn(),
});

const descriptors = (...ids: string[]) =>
	ids.map((id) => ({ id, kind: 'scene', attrs: {} })) as unknown as EmbedDescriptor[];

const article = (...ids: string[]) => {
	const placeholders = ids.map(placeholder);
	return { querySelectorAll: () => placeholders } as unknown as HTMLElement;
};

const mountedNow = () => mount.mock.calls.length - unmount.mock.calls.length;

describe('hydrateEmbeds', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('IntersectionObserver', ScrolledObserver);
		load.mockReset().mockResolvedValue({ default: {} });
		mount.mockClear();
		unmount.mockClear();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('loads an embed only when it comes near the viewport, and unmounts it after it leaves', async () => {
		hydrateEmbeds(article('a'), descriptors('a'));
		await vi.advanceTimersByTimeAsync(5000);
		expect(load).not.toHaveBeenCalled();

		scroll({ a: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(mountedNow()).toBe(1);

		scroll({ a: false });
		await vi.advanceTimersByTimeAsync(2000);
		expect(mountedNow()).toBe(0);
	});

	it('keeps the embeds when Svelte passes the same descriptors again', async () => {
		const same = descriptors('a');
		const action = hydrateEmbeds(article('a'), same);
		action.update(same);
		expect(same).toHaveLength(1);

		scroll({ a: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(mountedNow()).toBe(1);
	});

	it('does not mount what was scrolled past while it waited its turn', async () => {
		hydrateEmbeds(article('a', 'b', 'c'), descriptors('a', 'b', 'c'));
		scroll({ a: true, b: true, c: true });
		scroll({ a: false, b: false });
		await vi.advanceTimersByTimeAsync(5000);
		expect(mount.mock.calls.length).toBe(1);
		expect(mountedNow()).toBe(1);
	});

	it('drops an embed whose code arrives after the content was replaced', async () => {
		let arrive!: (module: { default: unknown }) => void;
		load.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
		const action = hydrateEmbeds(article('a'), descriptors('a'));
		scroll({ a: true });
		action.update([]);
		arrive({ default: {} });
		await vi.advanceTimersByTimeAsync(5000);
		expect(mount).not.toHaveBeenCalled();
	});

	it('goes on with the next embed when one fails to load', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		load.mockRejectedValueOnce(new Error('offline'));
		hydrateEmbeds(article('a', 'b'), descriptors('a', 'b'));
		scroll({ a: true, b: true });
		await vi.advanceTimersByTimeAsync(5000);
		expect(mountedNow()).toBe(1);
	});
});
