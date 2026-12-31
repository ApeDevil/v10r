import type { VotableAgeLevel } from '../../../src/lib/tribe/age.ts';
import { tally } from '../crowd.ts';
import type { Gathering } from '../gathering.ts';
import { tribeGround } from './tribe-ground.ts';

const ESTABLISHED_DAYS = 40;

export const ratingChanges: Gathering = {
	name: 'rating-changes',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const people = await crowd.residents(24);
		const lastStars = new Map<string, number>();

		const answers = await crowd.atOnce(
			people.map((person) => {
				const changes = Array.from({ length: 4 }, () => 1 + crowd.order.below(5));
				const withdraws = crowd.order.below(4) === 0;
				if (!withdraws) lastStars.set(person.name, changes[changes.length - 1]);
				return async () => {
					const given = [];
					for (const stars of changes) given.push(await ground.rate(person, stars, `${stars} stars from me`));
					if (withdraws) given.push(await ground.withdrawRating(person));
					return given;
				};
			}),
		);

		crowd.expect(
			'refused ratings',
			answers.flat().filter(({ status }) => status !== 204),
			[],
		);
		const { ratings, members } = await ground.stored();
		const kept = Object.fromEntries(ratings.map(({ userId, stars }) => [crowd.nameOf(userId), stars]));
		crowd.expect('stars kept of each person', kept, Object.fromEntries(lastStars));
		crowd.expect('members', members.length, 24);
		await ground.expectCountsToHold();
	},
};

export const ageVotes: Gathering = {
	name: 'age-votes',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const established = await crowd.residents(10, ESTABLISHED_DAYS);
		const newcomers = await crowd.residents(12);
		const administrator = await crowd.administrator();
		const [last, ...others] = established;
		const vote = (people: typeof established, level: VotableAgeLevel) =>
			crowd.atOnce(people.map((person) => () => ground.voteAge(person, level)));
		const raises = async () => (await ground.decisionsOf('age_raise')).map(({ ageLevel }) => ageLevel);
		const level = async () => (await ground.stored()).tribes[0].communityAgeLevel;

		await vote(newcomers.slice(3), 16);
		await crowd.atOnce(newcomers.slice(3).map((person) => () => ground.withdrawAgeVote(person)));
		const almost = await vote([...others, ...newcomers.slice(0, 3)], 16);
		crowd.expect('votes just short of a raise', tally(almost), { 200: 12 });
		crowd.expect('age level just short of a raise', await level(), 0);
		crowd.expect('raises before there are enough votes', await raises(), []);

		await vote([last, ...newcomers.slice(3)], 16);
		crowd.expect('age level after enough votes', await level(), 16);
		crowd.expect('raises after enough votes', await raises(), [16]);

		crowd.expect('votes for 18', tally(await vote(established, 18)), { 200: 10 });
		crowd.expect('raises after everyone changed to 18', await raises(), [16, 18]);
		const withheld = await crowd.atOnce([
			() => ground.read(),
			...established.slice(0, 4).map((person) => () => ground.read(person)),
			...newcomers.slice(0, 4).map((person) => () => ground.post(person, 'May I?')),
		]);
		crowd.expect('reading and posting above the proven age', tally(withheld), { age_restricted: 9 });

		const undone = await crowd.atOnce(Array.from({ length: 3 }, () => () => ground.undoAgeRaise(administrator)));
		crowd.expect('undoing one raise three times', tally(undone), { 204: 1, no_age_raise: 2 });
		await vote(newcomers.slice(0, 2), 18);
		crowd.expect('age level when votes from before the undo no longer count', await level(), 0);
		crowd.expect('members', (await ground.stored()).members.length, 22);
		await ground.expectCountsToHold();
	},
};
