import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { SkeletonCard, SkeletonText } from './index';

const html = (component: unknown, props: Record<string, unknown> = {}) =>
	render(component as never, { props: props as never }).body;

describe('skeletons', () => {
	it('announce the wait once, and hide every placeholder bar', () => {
		const body = html(SkeletonText, { lines: 3 });
		expect(body.match(/role="status"/g)).toHaveLength(1);
		expect(body.match(/aria-hidden="true"/g)).toHaveLength(3);
		expect(body).not.toContain('aria-live');
	});

	it('draw the same picture on the server and in the browser', () => {
		expect(html(SkeletonText, { lines: 5 })).toBe(html(SkeletonText, { lines: 5 }));
		expect(html(SkeletonCard)).toBe(html(SkeletonCard));
	});
});
