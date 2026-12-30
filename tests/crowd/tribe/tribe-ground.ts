import { and, eq, inArray, isNull } from 'drizzle-orm';
import { joinTribeInThePast, type Resident } from '../../../scripts/local-world/residents.ts';
import {
	notifications,
	tribe,
	tribeDecision,
	tribeFollow,
	tribeMember,
	tribePost,
	tribeRating,
	tribeReport,
} from '../../../src/lib/server/db/schema/index.ts';
import type { VotableAgeLevel } from '../../../src/lib/tribe/age.ts';
import type { PublicTribePost, TribePostPage } from '../../../src/lib/tribe/discussion.ts';
import type { TribeOpening } from '../../../src/lib/tribe/opening.ts';
import type { AuthorDecisionNotice, TribeDecisionType, TribeReportReason } from '../../../src/lib/tribe/reporting.ts';
import type { Crowd } from '../crowd.ts';

interface Decision {
	type: TribeDecisionType;
	reason?: TribeReportReason;
}

/** One tribe nobody has touched, and everything a person can do in it through the site. */
export function tribeGround(crowd: Crowd) {
	const seed = { type: 'test', id: crowd.ground };
	const inQuery = `type=${seed.type}&id=${seed.id}`;
	const { database } = crowd;
	const aboutPost = (postId: string) => ({ kind: 'post', postId }) as const;

	const ground = {
		seed,

		read: (reader?: Resident) => crowd.ask(reader, 'GET', `/api/tribe?${inQuery}`),

		async opening(reader?: Resident): Promise<TribeOpening> {
			return (await ground.read(reader)).data as TribeOpening;
		},

		async allPosts(reader?: Resident): Promise<PublicTribePost[]> {
			const posts: PublicTribePost[] = [];
			let cursor: string | null = null;
			do {
				const next: string = cursor ? `&cursor=${cursor}` : '';
				const page = (await crowd.ask(reader, 'GET', `/api/tribe/posts?${inQuery}${next}`)).data as TribePostPage;
				posts.push(...page.posts);
				cursor = page.nextCursor;
			} while (cursor);
			return posts;
		},

		post: (author: Resident, body: string, clientNonce: string = crypto.randomUUID()) =>
			crowd.ask(author, 'POST', '/api/tribe/posts', { seed, body, clientNonce }),

		async standingPost(author: Resident, body: string): Promise<PublicTribePost> {
			return (await ground.post(author, body)).data as PublicTribePost;
		},

		join: (person: Resident) => crowd.ask(person, 'POST', '/api/tribe/membership', { seed }),
		leave: (person: Resident) => crowd.ask(person, 'DELETE', '/api/tribe/membership', { seed }),

		joinInThePast: (people: Resident[], memberDays: number) =>
			joinTribeInThePast(database, { seed, userIds: people.map(({ id }) => id), memberDays }),

		rate: (person: Resident, stars: number, critique?: string) =>
			crowd.ask(person, 'PUT', '/api/tribe/rating', { seed, stars, critique }),
		withdrawRating: (person: Resident) => crowd.ask(person, 'DELETE', '/api/tribe/rating', { seed }),

		voteAge: (person: Resident, ageLevel: VotableAgeLevel) =>
			crowd.ask(person, 'PUT', '/api/tribe/age-vote', { seed, ageLevel }),
		withdrawAgeVote: (person: Resident) => crowd.ask(person, 'DELETE', '/api/tribe/age-vote', { seed }),
		undoAgeRaise: (administrator: Resident) =>
			crowd.ask(administrator, 'POST', '/api/admin/tribe/age', {
				seed,
				ageLevel: 0,
				explanation: 'It suits everyone.',
			}),

		follow: (person: Resident, isFollowing: boolean) =>
			crowd.ask(person, 'PUT', '/api/tribe/follow', { seed, isFollowing }),

		report: (reporter: Resident, postId: string, reason: TribeReportReason = 'harassment') =>
			crowd.ask(reporter, 'POST', '/api/tribe/reports', { seed, target: aboutPost(postId), reason }),
		decide: (administrator: Resident, postId: string, decision: Decision) =>
			crowd.ask(administrator, 'POST', '/api/admin/tribe/decisions', {
				seed,
				target: aboutPost(postId),
				explanation: 'Read and decided.',
				...decision,
			}),
		appeal: (author: Resident, decisionId: string) =>
			crowd.ask(author, 'POST', '/api/tribe/appeals', { decisionId, appeal: 'I meant it kindly.' }),
		async decisionNotice(author: Resident, postId: string): Promise<AuthorDecisionNotice> {
			const answer = await crowd.ask(author, 'GET', `/api/tribe/decisions?kind=post&postId=${postId}`);
			return answer.data as AuthorDecisionNotice;
		},

		/** What the database holds about this tribe, whatever the site says. */
		async stored() {
			const tribes = await database
				.select()
				.from(tribe)
				.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id)));
			const ids = tribes.map(({ id }) => id);
			const [members, posts, ratings, reports, decisions] = await Promise.all([
				database.select().from(tribeMember).where(inArray(tribeMember.tribeId, ids)),
				database.select().from(tribePost).where(inArray(tribePost.tribeId, ids)),
				database.select().from(tribeRating).where(inArray(tribeRating.tribeId, ids)),
				database.select().from(tribeReport).where(inArray(tribeReport.tribeId, ids)),
				database
					.select()
					.from(tribeDecision)
					.where(inArray(tribeDecision.tribeId, ids))
					.orderBy(tribeDecision.decidedAt),
			]);
			return { tribes, members, posts, ratings, reports, decisions };
		},

		async decisionsOf(type: TribeDecisionType) {
			return (await ground.stored()).decisions.filter((decision) => decision.type === type);
		},

		unnoticedFollowers: () =>
			database
				.select({ userId: tribeFollow.userId })
				.from(tribeFollow)
				.innerJoin(tribe, eq(tribe.id, tribeFollow.tribeId))
				.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id), isNull(tribeFollow.noticeSentAt))),

		noticesOf: (people: readonly Resident[], messageKey: string) =>
			database
				.select({ userId: notifications.userId })
				.from(notifications)
				.where(
					and(
						inArray(
							notifications.userId,
							people.map(({ id }) => id),
						),
						eq(notifications.messageKey, messageKey),
					),
				),

		/** What every gathering must leave true: one tribe, and counts that say what is there. */
		async expectCountsToHold(reader?: Resident): Promise<void> {
			const { tribes, members, posts, ratings } = await ground.stored();
			crowd.expect('tribes of one seed', tribes.length, 1);
			if (tribes.length === 0) return;
			const standing = posts.filter(({ deletedAt }) => deletedAt === null);
			const visible = standing.filter(({ status }) => status === 'visible');
			const stars = ratings.reduce((sum, rating) => sum + rating.stars, 0);
			const counted = {
				memberCount: members.length,
				postCount: visible.length,
				ratingCount: ratings.length,
			};
			const [{ memberCount, postCount, ratingCount, ratingTotal }] = tribes;
			crowd.expect('stored counts', { memberCount, postCount, ratingCount }, counted);
			crowd.expect('stored stars', ratingTotal, stars);

			const { summary } = await ground.opening(reader);
			crowd.expect(
				'counts the site shows',
				{ memberCount: summary?.memberCount, postCount: summary?.postCount, ratingCount: summary?.ratingCount },
				counted,
			);
			crowd.expect('average the site shows', summary?.averageStars, ratings.length > 0 ? stars / ratings.length : null);

			const shown = await ground.allPosts(reader);
			const idsInOrder = (some: { id: string }[]) => some.map(({ id }) => id).sort();
			crowd.expect('posts the site lists', idsInOrder(shown), idsInOrder(standing));
			crowd.expect(
				'withheld posts whose words the site shows',
				shown.filter(({ status, body, isOwn }) => status !== 'visible' && body !== null && !isOwn),
				[],
			);
		},
	};
	return ground;
}
