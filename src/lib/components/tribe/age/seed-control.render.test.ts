import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import SeedControl from './SeedControl.svelte';

const VIEWER = { isMember: true, isFollowing: false, stars: null, ageVote: null };
const SUMMARY = {
	memberCount: 12,
	postCount: 0,
	ratingCount: 0,
	averageStars: null,
	communityAgeLevel: 12 as const,
	lastActivityAt: '2026-12-29T00:00:00.000Z',
};

function drawn(opening: Partial<TribeOpening>): string {
	return render(SeedControl as Component<SeedControlProps>, {
		props: {
			seed: { type: 'pattern', id: 'comments' },
			actions: [],
			opening: { summary: null, viewer: null, discussion: null, ...opening },
			refresh: async () => {},
		},
	}).body;
}

describe('the age control in the drawer', () => {
	it('tells a signed-out reader the level and offers no vote', () => {
		const html = drawn({ summary: SUMMARY });
		expect(html).toContain('from 12 years');
		expect(html).not.toContain('<button');
	});

	it('works before anyone has acted', () => {
		expect(drawn({ viewer: VIEWER })).toContain('Suggest an age level');
	});

	it('shows a member the vote they cast', () => {
		expect(drawn({ summary: SUMMARY, viewer: { ...VIEWER, ageVote: 16 } })).toContain('Your suggestion: from 16 years');
	});
});
