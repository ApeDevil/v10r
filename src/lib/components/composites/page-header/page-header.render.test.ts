import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import PageHeader from './PageHeader.svelte';

const html = (props: Record<string, unknown>) => render(PageHeader as never, { props: props as never }).body;

describe('PageHeader', () => {
	it('marks only the last breadcrumb as the current page', () => {
		const body = html({
			title: 'Edit',
			breadcrumbs: [{ label: 'Docs', href: '/docs' }, { label: 'Stack' }, { label: 'Edit', href: '/docs/stack/edit' }],
		});
		expect(body.match(/aria-current="page"/g)).toHaveLength(1);
		expect(body).toMatch(/aria-current="page"[^>]*>Edit</);
		expect(body).toContain('href="/docs"');
		expect(body).not.toContain('href="/docs/stack/edit"');
	});

	it('writes a title, a description and a breadcrumb label as text, never as markup', () => {
		const hostile = '<img src=x onerror=alert(1)>';
		const body = html({
			title: hostile,
			description: hostile,
			breadcrumbs: [{ label: hostile, href: '/' }, { label: 'x' }],
		});
		expect(body).not.toContain('<img');
		expect(body.match(/&lt;img/g)).toHaveLength(3);
	});

	it('has one h1 and no breadcrumb landmark when there is no trail', () => {
		const body = html({ title: 'Home' });
		expect(body.match(/<h1/g)).toHaveLength(1);
		expect(body).not.toContain('<nav');
	});
});
