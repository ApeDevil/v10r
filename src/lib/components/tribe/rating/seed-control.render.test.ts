import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { TribeOpening, TribeSummary, TribeViewer } from '#lib/tribe/opening.ts';
import CritiqueList from './CritiqueList.svelte';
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
			actions: [],
			opening: { summary: null, viewer: null, discussion: null, ...opening },
			refresh: async () => {},
		},
	});
	return body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
}

describe('the rating of a seed', () => {
	it('shows the average with the number of ratings, without a discussion', () => {
		const shown = text({ summary, viewer });
		expect(shown).toMatch(/4\.3 out of 5 · Ratings: 12/);
		expect(shown).toContain('Rate');
		expect(shown).toContain('Critiques');
	});

	it('invites the first rating instead of an average of zero', () => {
		const shown = text({ viewer });
		expect(shown).toContain('No ratings yet');
		expect(shown).not.toMatch(/out of 5|Critiques/);
	});

	it('names the own stars, and asks a signed-out reader to sign in', () => {
		expect(text({ summary, viewer: { ...viewer, stars: 1 } })).toContain('Your rating: 1 out of 5. Change');
		expect(text({ summary })).toContain('Sign in to rate');
	});
});

describe('a critique in the list', () => {
	const critique = {
		ratingId: 'tra_1',
		authorName: 'Anna',
		isOwn: false,
		stars: 2,
		critique: 'Too long',
		status: 'visible',
		updatedAt: '2026-12-29T12:00:00.000Z',
	} as const;
	const listed = (isReportable: boolean) =>
		render(CritiqueList, {
			props: {
				critiques: [critique, { ...critique, ratingId: 'tra_2', isOwn: true, status: 'hidden' }],
				seed: { type: 'pattern', id: 'comments' },
				isReportable,
				refresh: async () => {},
			},
		}).body;

	it('can be reported, and explains to its author why it is hidden', () => {
		expect(listed(true).match(/aria-label="Report this critique"/g)).toHaveLength(1);
		expect(listed(true)).toContain('aria-label="Why is this hidden?"');
	});

	it('offers neither where the seed type has reporting off', () => {
		expect(listed(false)).not.toContain('<button');
	});
});
