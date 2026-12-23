import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkHoneypot, HONEYPOT_MIN_FILL_MS } from './honeypot';

afterEach(() => {
	vi.useRealTimers();
});

describe('checkHoneypot', () => {
	it('admits at the minimum fill time and refuses one millisecond before it, or a render time in the future', () => {
		vi.useFakeTimers({ now: 1_000_000 });
		const checkAt = (renderedAt: number) => checkHoneypot({ honeypot: '', renderedAt }).allowed;
		expect(checkAt(1_000_000 - HONEYPOT_MIN_FILL_MS)).toBe(true);
		expect(checkAt(1_000_000 - HONEYPOT_MIN_FILL_MS + 1)).toBe(false);
		expect(checkAt(1_000_001)).toBe(false);
	});

	it('allows a clean, human-paced submission', () => {
		const renderedAt = Date.now() - (HONEYPOT_MIN_FILL_MS + 3000);
		expect(checkHoneypot({ honeypot: '', renderedAt }).allowed).toBe(true);
		expect(checkHoneypot({ honeypot: null, renderedAt }).allowed).toBe(true);
	});

	it('denies when the honeypot field is filled (bot)', () => {
		const renderedAt = Date.now() - 10_000;
		expect(checkHoneypot({ honeypot: 'http://spam', renderedAt }).allowed).toBe(false);
	});

	it('denies a too-fast submission', () => {
		expect(checkHoneypot({ honeypot: '', renderedAt: Date.now() }).allowed).toBe(false);
	});

	it('denies a forged / non-finite renderedAt instead of letting it slip the speed check', () => {
		expect(checkHoneypot({ honeypot: '', renderedAt: Number.NaN }).allowed).toBe(false);
		expect(checkHoneypot({ honeypot: '', renderedAt: Number.POSITIVE_INFINITY }).allowed).toBe(false);
		// @ts-expect-error — exercising a malformed payload the type system would forbid
		expect(checkHoneypot({ honeypot: '', renderedAt: undefined }).allowed).toBe(false);
	});
});
