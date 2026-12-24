import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import EmptyState from './EmptyState.svelte';

const html = (props: Record<string, unknown>) => render(EmptyState as never, { props: props as never }).body;

describe('EmptyState', () => {
	it('draws a hidden icon, the title, the reason and the way out', () => {
		const body = html({
			icon: 'i-lucide-inbox',
			title: 'No comments yet',
			description: 'Be the first.',
			children: createRawSnippet(() => ({ render: () => '<a href="/write">Write one</a>' })),
		});
		expect(body).toMatch(/aria-hidden="true"[^>]*>\s*<span class="i-lucide-inbox/);
		expect(body).toMatch(/<h2[^>]*>No comments yet</);
		expect(body).toContain('Be the first.');
		expect(body).toContain('<a href="/write">Write one</a>');
	});

	it('needs only a title: no empty icon, text or action box is drawn', () => {
		const body = html({ title: 'Nothing matches' });
		expect(body).toContain('Nothing matches');
		expect(body).not.toMatch(/empty-(icon|description|actions)/);
	});
});
