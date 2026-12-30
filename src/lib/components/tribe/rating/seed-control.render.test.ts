import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { TribeOpening, TribeSummary, TribeViewer } from '#lib/tribe/opening.ts';
import SeedControl from './SeedControl.svelte';

const summary: TribeSummary = {
	memberCount: 12,
	postCount: 0,
	ratingCount: 12,
	averageStars: 4.25,
	communityAgeLevel: 0,
	lastActivityAt: '2026-12-29T12:00:00.000Z',
};
const viewer: TribeViewer = { isMember: false, isFollowing: false, stars: null, ageVote: null };

function text(opening: Partial<TribeOpening>): string {
	const { body } = render(SeedControl, {
		props: {
			seed: { type: 'pattern', id: 'comments' },
			opening: { summary: null, viewer: null, discussion: null, ...opening },
			refresh: async () => {},
		},
	});
	return body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
}

describe('the rating of a seed', () => {
	it('shows the average with the number of ratings, without a discussion', () => {
		const shown = text({ summary, viewer });
		expect(shown).toMatch(/4\.3 out of 5 · 12 ratings/);
		expect(shown).toContain('Rate');
		expect(shown).toContain('Critiques');
	});

	it('invites the first rating instead of an average of zero', () => {
		const shown = text({ viewer });
		expect(shown).toContain('No ratings yet');
		expect(shown).not.toMatch(/out of 5|Critiques/);
	});

	it('names the own stars, and asks a signed-out reader to sign in', () => {
		expect(text({ summary, viewer: { ...viewer, stars: 1 } })).toContain('Your rating: 1 star. Change');
		expect(text({ summary })).toContain('Sign in to rate');
	});
});
