import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fadeIn } from './fadeIn';

const VIEWPORT = 600;

let report: (visiblePx: number, heightPx: number) => void;

class ViewportObserver {
	#threshold: number;
	#lastSeen: boolean | null = null;
	disconnected = false;

	constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
		this.#threshold = Number(options.threshold ?? 0);
		report = (visiblePx, heightPx) => {
			const intersectionRatio = Math.min(visiblePx, VIEWPORT) / heightPx;
			const isIntersecting = visiblePx > 0 && intersectionRatio >= this.#threshold;
			if (this.disconnected || isIntersecting === this.#lastSeen) return;
			this.#lastSeen = isIntersecting;
			const entry = { isIntersecting, intersectionRatio } as IntersectionObserverEntry;
			callback([entry], this as unknown as IntersectionObserver);
		};
	}

	observe(): void {}

	disconnect(): void {
		this.disconnected = true;
	}
}

const painted = () => ({ style: {} as CSSStyleDeclaration }) as HTMLElement;

describe('fadeIn', () => {
	beforeEach(() => {
		vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
		vi.stubGlobal('IntersectionObserver', ViewportObserver);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('never hides a node of which only a sliver is on screen at hydration', () => {
		const node = painted();
		fadeIn(node);
		report(10, 200);
		expect(node.style.opacity).toBeUndefined();
	});

	it('hides a node below the fold and reveals it when it scrolls in', () => {
		const node = painted();
		fadeIn(node);
		report(0, 200);
		expect(node.style.opacity).toBe('0');
		report(40, 200);
		expect(node.style.opacity).toBe('1');
	});

	it('reveals a node taller than ten viewports', () => {
		const node = painted();
		fadeIn(node);
		report(0, VIEWPORT * 15);
		report(VIEWPORT, VIEWPORT * 15);
		expect(node.style.opacity).toBe('1');
	});

	it('leaves everything painted when the visitor asked for less motion', () => {
		vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
		const node = painted();
		expect(fadeIn(node)).toBeUndefined();
		expect(node.style.opacity).toBeUndefined();
	});
});
