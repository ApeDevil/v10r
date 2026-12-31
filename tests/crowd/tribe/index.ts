import type { CrowdedFeature } from '../gathering.ts';
import { TRIBE_BROKEN_RULES } from './broken-rules.ts';
import { firstPosts, joiningAndLeaving, spam } from './discussion.ts';
import { erasureInDiscussion } from './erasure.ts';
import { follows } from './following.ts';
import { appealAndReversal, reportStorms } from './moderation.ts';
import { ageVotes, ratingChanges } from './opinion.ts';

export const tribeInCrowd: CrowdedFeature = {
	gatherings: [
		firstPosts,
		joiningAndLeaving,
		ratingChanges,
		ageVotes,
		follows,
		reportStorms,
		appealAndReversal,
		spam,
		erasureInDiscussion,
	],
	brokenRules: TRIBE_BROKEN_RULES,
};
