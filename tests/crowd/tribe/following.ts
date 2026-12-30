import { tally } from '../crowd.ts';
import type { Gathering } from '../gathering.ts';
import { tribeGround } from './tribe-ground.ts';

const NOTICE = 'tribe_follow_notice';

export const follows: Gathering = {
	name: 'follows',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const people = await crowd.residents(20);
		const authors = await crowd.residents(6);

		const isFollowing = new Map(people.map((person) => [person, false]));
		const answers = await crowd.atOnce(
			people.map((person) => {
				const wishes = Array.from({ length: 4 }, () => crowd.order.below(2) === 0);
				isFollowing.set(person, wishes[wishes.length - 1]);
				return async () => {
					const given = [];
					for (const wish of wishes) given.push(await ground.follow(person, wish));
					return given;
				};
			}),
		);
		crowd.expect('answers to following', tally(answers.flat()), { 200: 80 });
		const followers = people.filter((person) => isFollowing.get(person));
		const noticed = async () =>
			(await ground.noticesOf([...people, ...authors], NOTICE)).map(({ userId }) => crowd.nameOf(userId)).sort();
		const postAtOnce = () => crowd.atOnce(authors.map((author) => () => ground.post(author, 'News')));

		await postAtOnce();
		const wanted = followers.map(({ name }) => name).sort();
		crowd.expect(
			'notices of six posts to people who have not come back',
			await crowd.aftermath(noticed, (notices) => notices.length >= wanted.length),
			wanted,
		);

		const returned = followers.slice(0, Math.ceil(followers.length / 2));
		await crowd.atOnce(returned.map((person) => () => ground.opening(person)));
		await crowd.aftermath(
			async () => (await ground.unnoticedFollowers()).length,
			(waiting) => waiting === returned.length,
		);
		await postAtOnce();
		const wantedLater = [...wanted, ...returned.map(({ name }) => name)].sort();
		crowd.expect(
			'notices after half of them came back',
			await crowd.aftermath(noticed, (notices) => notices.length >= wantedLater.length),
			wantedLater,
		);
		crowd.expect('members, who are the authors alone', (await ground.stored()).members.length, 6);
		await ground.expectCountsToHold();
	},
};
