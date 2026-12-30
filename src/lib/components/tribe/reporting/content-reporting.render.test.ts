import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { PublicTribePost } from '#lib/tribe/discussion.ts';
import PostControl from './PostControl.svelte';
import SeedControl from './SeedControl.svelte';

const seed = { type: 'pattern', id: 'comments' };
const refresh = async () => {};

const controlOn = (post: Pick<PublicTribePost, 'isOwn' | 'status'>) =>
	render(PostControl, {
		props: {
			seed,
			refresh,
			post: {
				id: 'tpo_1',
				authorName: 'Anna',
				body: 'Hello',
				createdAt: '2026-12-01T00:00:00.000Z',
				editedAt: null,
				...post,
			},
		},
	}).body;

describe('the reporting control', () => {
	it.each([
		['report a post of someone else', { isOwn: false, status: 'visible' }, 'Report this post'],
		['ask why their own post is hidden', { isOwn: true, status: 'hidden' }, 'Why is this hidden?'],
		['ask why their own post was removed', { isOwn: true, status: 'removed' }, 'Why was this removed?'],
	] as const)('lets a reader %s', (_what, post, label) => {
		expect(controlOn(post)).toContain(`aria-label="${label}"`);
	});

	it.each([
		['their own visible post', { isOwn: true, status: 'visible' }],
		['a hidden post of someone else', { isOwn: false, status: 'hidden' }],
	] as const)('offers nothing on %s', (_what, post) => {
		expect(controlOn(post)).not.toContain('<button');
	});

	it('names the control about the seed in words', () => {
		const opening = { summary: null, viewer: null, discussion: null };
		expect(render(SeedControl, { props: { seed, actions: [], opening, refresh } }).body).toContain('Report this');
	});
});
