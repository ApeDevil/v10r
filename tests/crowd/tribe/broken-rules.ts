import type { BrokenRule } from '../gathering.ts';

const TRIBE = 'src/lib/server/tribe';

export const TRIBE_BROKEN_RULES: readonly BrokenRule[] = [
	{
		rule: 'a post sent twice is written once',
		gathering: 'first-posts',
		file: `${TRIBE}/discussion/mutations.ts`,
		code: 'authorId: author.id, body, clientNonce }',
		brokenCode: 'authorId: author.id, body, clientNonce: crypto.randomUUID() }',
		noticedAs: 'posts of one author who sent twice',
	},
	{
		rule: 'joining twice counts one member',
		gathering: 'joining-and-leaving',
		file: `${TRIBE}/open-tribe.ts`,
		code: 'if (added.length === 0) return { joined: false };',
		brokenCode: '',
		noticedAs: 'stored counts',
	},
	{
		rule: 'changing a rating replaces its stars',
		gathering: 'rating-changes',
		file: `${TRIBE}/rating/rate-seed.ts`,
		code: 'stars: stars - (held?.stars ?? 0)',
		brokenCode: 'stars: held ? 0 : stars',
		noticedAs: 'stored stars',
	},
	{
		rule: 'the vote of a new account weighs less',
		gathering: 'age-votes',
		file: 'src/lib/tribe/raise-rule.ts',
		code: 'NEW_ACCOUNT_VOTE_WEIGHT = 1',
		brokenCode: 'NEW_ACCOUNT_VOTE_WEIGHT = 4',
		noticedAs: 'raises before there are enough votes',
	},
	{
		rule: 'a follower gets one notice until they come back',
		gathering: 'follows',
		file: `${TRIBE}/follow/announce-post.ts`,
		code: 'isNull(tribeFollow.noticeSentAt), ',
		brokenCode: '',
		noticedAs: 'notices of six posts to people who have not come back',
	},
	{
		rule: 'new members cannot hide a post',
		gathering: 'report-storms',
		file: 'src/lib/tribe/report-trust.ts',
		code: 'TRUSTED_AFTER_DAYS = 7',
		brokenCode: 'TRUSTED_AFTER_DAYS = 0',
		noticedAs: 'post after a storm of newcomers',
	},
	{
		rule: 'a decision can be appealed once',
		gathering: 'appeal-and-reversal',
		file: `${TRIBE}/reporting/appeal.ts`,
		code: "if (current.appealedAt) throw new ReportingRefusedError('already_appealed');",
		brokenCode: '',
		noticedAs: 'appeals of the author',
	},
	{
		rule: 'one person posts five times a minute at most',
		gathering: 'spam',
		file: 'src/routes/api/tribe/tribe-request.ts',
		code: "createLimiter('ratelimit:tribe:post', 5,",
		brokenCode: "createLimiter('ratelimit:tribe:post', 50,",
		noticedAs: 'answers to the spam',
	},
	{
		rule: 'erasing an account corrects the counts',
		gathering: 'erasure-in-discussion',
		file: `${TRIBE}/erase-participation.ts`,
		code: 'if (locked.length === 0) return;',
		brokenCode: 'if (locked.length >= 0) return;',
		noticedAs: 'stored counts',
	},
];
