import { inArray } from 'drizzle-orm';
import { user } from '../../../src/lib/server/db/schema/index.ts';
import { tally } from '../crowd.ts';
import type { Gathering } from '../gathering.ts';
import { tribeGround } from './tribe-ground.ts';

const LONG_TIME_DAYS = 30;

export const erasureInDiscussion: Gathering = {
	name: 'erasure-in-discussion',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const people = await crowd.residents(20, LONG_TIME_DAYS);
		await ground.joinInThePast(people, LONG_TIME_DAYS);
		const leaving = crowd.order.shuffled(people).slice(0, 5);
		const staying = people.filter((person) => !leaving.includes(person));

		const posts = await crowd.atOnce(people.map((person) => () => ground.standingPost(person, `By ${person.name}`)));
		await crowd.atOnce(people.map((person, index) => () => ground.rate(person, 1 + (index % 5))));
		await crowd.atOnce(
			people.map((person, index) => () => ground.report(person, posts[(index + 1) % posts.length].id, 'other')),
		);

		const [erased, talk] = await Promise.all([
			crowd.atOnce(leaving.map((person) => () => crowd.ask(person, 'DELETE', '/api/account'))),
			crowd.atOnce(
				staying.flatMap((person) => {
					const reported = crowd.order.pick(posts.filter(({ id }) => id !== posts[people.indexOf(person)].id));
					return [
						() => ground.post(person, 'Still here'),
						() => ground.rate(person, 1 + crowd.order.below(5)),
						() => ground.report(person, reported.id),
					];
				}),
			),
			crowd.atOnce(
				leaving.flatMap((resident) =>
					['One last word', 'And another'].map((words) => () => {
						const body = { seed: ground.seed, body: words, clientNonce: crypto.randomUUID() };
						return crowd.askUnjudged({ resident, method: 'POST', path: '/api/tribe/posts', body });
					}),
				),
			),
		]);

		crowd.expect('answers to erasing an account', tally(erased), { 204: 5 });
		const refused = Object.keys(tally(talk)).filter(
			(kind) => !['200', '201', '204', 'content_not_found'].includes(kind),
		);
		crowd.expect('answers the others should not have got', refused, []);

		const goneIds = leaving.map(({ id }) => id);
		const accounts = await crowd.database.select({ id: user.id }).from(user).where(inArray(user.id, goneIds));
		crowd.expect('accounts left', accounts, []);
		const stored = await ground.stored();
		const isOfTheGone = (id: string | null) => id !== null && goneIds.includes(id);
		crowd.expect(
			'traces of the people who left',
			{
				posts: stored.posts.filter(({ authorId }) => isOfTheGone(authorId)).length,
				ratings: stored.ratings.filter(({ userId }) => isOfTheGone(userId)).length,
				memberships: stored.members.filter(({ userId }) => isOfTheGone(userId)).length,
				reports: stored.reports.filter(({ reporterId }) => isOfTheGone(reporterId)).length,
			},
			{ posts: 0, ratings: 0, memberships: 0, reports: 0 },
		);
		crowd.expect('members who stayed', stored.members.length, staying.length);
		await ground.expectCountsToHold(staying[0]);
	},
};
