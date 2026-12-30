import { tally } from '../crowd.ts';
import type { Gathering } from '../gathering.ts';
import { tribeGround } from './tribe-ground.ts';

const LONG_TIME_DAYS = 30;
const NOT_YET_TRUSTED_DAYS = 6;

export const reportStorms: Gathering = {
	name: 'report-storms',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const author = await crowd.resident();
		const strangers = await crowd.residents(6);
		const newMembers = await crowd.residents(12, LONG_TIME_DAYS);
		const [first, second, ...longTime] = await crowd.residents(12, LONG_TIME_DAYS);
		await ground.joinInThePast(newMembers, NOT_YET_TRUSTED_DAYS);
		await ground.joinInThePast([first, second, ...longTime], LONG_TIME_DAYS);
		const { id: postId } = await ground.standingPost(author, 'Something people argue about');
		const reportAll = (reporters: typeof longTime) =>
			crowd.atOnce(reporters.map((reporter) => () => ground.report(reporter, postId)));
		const statusOfPost = async () => (await ground.stored()).posts[0].status;

		const fromNewcomers = await reportAll([...strangers, ...newMembers]);
		crowd.expect('answers to reports of newcomers', tally(fromNewcomers), { 200: 18 });
		crowd.expect('post after a storm of newcomers', await statusOfPost(), 'visible');

		const fromTwo = await reportAll([first, first, first, second, second, second]);
		const repeats = fromTwo.filter(({ data }) => (data as { alreadyReported: boolean })?.alreadyReported);
		crowd.expect('reports counted as repeats', repeats.length, 4);
		crowd.expect('post after two long-time members reported three times each', await statusOfPost(), 'visible');
		crowd.expect('own post reported', (await ground.report(author, postId)).refusal, 'own_content');

		await reportAll(longTime);
		crowd.expect('post after a storm of long-time members', await statusOfPost(), 'hidden');
		crowd.expect('decisions to hide', (await ground.decisionsOf('hide')).length, 1);
		crowd.expect('reports kept', (await ground.stored()).reports.length, 30);
		crowd.expect('notices to the author', (await ground.noticesOf([author], 'notif_tribe_hidden')).length, 1);
		const [seenByAuthor] = await ground.allPosts(author);
		crowd.expect('own words the author still sees', seenByAuthor.body, 'Something people argue about');
		await ground.expectCountsToHold(first);
	},
};

export const appealAndReversal: Gathering = {
	name: 'appeal-and-reversal',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const [author, stranger] = await crowd.residents(2);
		const administrator = await crowd.administrator();
		const longTime = await crowd.residents(8, LONG_TIME_DAYS);
		await ground.joinInThePast(longTime, LONG_TIME_DAYS);
		const { id: postId } = await ground.standingPost(author, 'A joke that went wrong');
		await crowd.atOnce(longTime.slice(0, 3).map((reporter) => () => ground.report(reporter, postId)));
		const { decisionId, isAutomatic } = await ground.decisionNotice(author, postId);
		crowd.expect('the site says that nobody has decided yet', isAutomatic, true);

		const [foreign, ...own] = await crowd.atOnce([
			() => ground.appeal(stranger, decisionId),
			...Array.from({ length: 4 }, () => () => ground.appeal(author, decisionId)),
		]);
		crowd.expect('appeal of someone else', foreign.refusal, 'decision_not_found');
		crowd.expect('appeals of the author', tally(own), { 204: 1, already_appealed: 3 });

		const reversals = await crowd.atOnce(
			Array.from({ length: 4 }, () => () => ground.decide(administrator, postId, { type: 'restore' })),
		);
		crowd.expect('reversals', tally(reversals), { 200: 1, decision_outdated: 3 });
		const { posts, reports, decisions } = await ground.stored();
		crowd.expect('post after the reversal', posts[0].status, 'visible');
		crowd.expect(
			'reports after the reversal',
			reports.map(({ status }) => status),
			['dismissed', 'dismissed', 'dismissed'],
		);
		const appealed = decisions.filter(({ appealedAt }) => appealedAt);
		crowd.expect('appeals left open', appealed.filter(({ appealSettledAt }) => !appealSettledAt).length, 0);
		crowd.expect('notices of the reversal', (await ground.noticesOf([author], 'notif_tribe_restored')).length, 1);
		crowd.expect('appeal after the reversal', (await ground.appeal(author, decisionId)).refusal, 'appeal_closed');

		await crowd.atOnce(longTime.slice(3).map((reporter) => () => ground.report(reporter, postId)));
		crowd.expect(
			'post after a new storm about what a person has judged',
			(await ground.stored()).posts[0].status,
			'visible',
		);
		await ground.expectCountsToHold(stranger);
	},
};
