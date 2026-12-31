import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Page from './+page.svelte';

const data = (counts: { conversations: number; comments: number; feedback: number; palettes: number }) => ({
	title: 'Overview',
	setup: [
		{ id: 'name', label: 'Add your name', done: true, href: '/account/settings' },
		{ id: 'passkey', label: 'Add a passkey', done: false, href: '/account/security' },
	],
	accountSetup: null,
	resumeSetup: 'Show account setup',
	linkError: null,
	counts,
	previousSignIn: '2026-12-20T09:30:00.000Z',
	notifications: [
		{
			id: 'n1',
			title: 'Your feedback was answered',
			createdAt: '2026-12-21T10:00:00.000Z',
			read: false,
			href: '/en/docs/pattern-library/toasts#tribe-pattern-toasts',
		},
	],
	advanced: { id: 'user_123', email: 'reader@example.org' },
	locale: 'en',
});

describe('the account overview', () => {
	it('leads with what is left to set up, counts what is the reader’s and keeps the user id under Advanced', () => {
		const html = render(Page, {
			props: { data: data({ conversations: 4, comments: 0, feedback: 1, palettes: 0 }) as never },
		}).body;
		expect(html).toContain('1 of 2 done');
		expect(html).toContain('href="/account/security"');
		expect(html).toMatch(/<details class="advanced[^"]*">[\s\S]*user_123[\s\S]*<\/details>/);
		expect(html).toContain('href="/account/feedback"');
		expect(html).toContain('Your feedback was answered');
		expect(html).toContain('href="/en/docs/pattern-library/toasts#tribe-pattern-toasts"');
		expect(html).not.toMatch(/undefined|NaN|\[object Object\]|account_[a-z_]+/);
	});

	it('offers what an account gives only for what the reader has not used yet', () => {
		const fresh = render(Page, {
			props: { data: data({ conversations: 0, comments: 0, feedback: 0, palettes: 0 }) as never },
		}).body;
		expect(fresh).toContain('What an account gives you');
		expect(fresh).toContain('Ask Velo');
		const busy = render(Page, {
			props: { data: data({ conversations: 2, comments: 1, feedback: 3, palettes: 1 }) as never },
		}).body;
		expect(busy).not.toContain('What an account gives you');
	});
});
