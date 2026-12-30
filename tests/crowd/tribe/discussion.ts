import { setTimeout } from 'node:timers/promises';
import type { Resident } from '../../../scripts/local-world/residents.ts';
import type { PublicTribePost } from '../../../src/lib/tribe/discussion.ts';
import { tally } from '../crowd.ts';
import type { Gathering } from '../gathering.ts';
import { tribeGround } from './tribe-ground.ts';

const MINUTE_MS = 60_000;
const BURST_MS = 8_000;

export const firstPosts: Gathering = {
	name: 'first-posts',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const authors = await crowd.residents(40);
		const impatient = new Set(crowd.order.shuffled(authors).slice(0, 8));

		const answers = await crowd.atOnce(
			authors.map((author) => async () => {
				const nonce = crypto.randomUUID();
				const send = () => ground.post(author, `Hello from ${author.name}`, nonce);
				return Promise.all(impatient.has(author) ? [send(), send()] : [send()]);
			}),
		);

		crowd.expect('answers to the first posts', tally(answers.flat()), { 201: 40, 200: 8 });
		const postIds = answers.map((sent) => new Set(sent.map(({ data }) => (data as PublicTribePost)?.id)).size);
		crowd.expect('posts of one author who sent twice', Math.max(...postIds), 1);
		const { posts, members } = await ground.stored();
		crowd.expect('posts written', posts.length, 40);
		crowd.expect('members', members.length, 40);
		await ground.expectCountsToHold();
	},
};

export const joiningAndLeaving: Gathering = {
	name: 'joining-and-leaving',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const [founder, ...people] = await crowd.residents(31);

		const early = await crowd.atOnce(people.map((person) => () => ground.join(person)));
		crowd.expect('joining where nobody has acted', tally(early), { tribe_not_open: 30 });
		crowd.expect('tribes opened by joining', (await ground.stored()).tribes.length, 0);
		await ground.post(founder, 'Come in');

		const isIn = new Map<Resident, boolean>([[founder, true]]);
		const visits = people.map((person) => {
			const steps = Array.from({ length: 5 }, () => crowd.order.pick([ground.join, ground.leave]));
			isIn.set(person, steps.at(-1) === ground.join);
			return async () => {
				const answers = [];
				for (const step of steps) answers.push(...(await Promise.all([step(person), step(person)])));
				return answers;
			};
		});
		const answers = await crowd.atOnce(visits);

		crowd.expect('answers to joining and leaving', tally(answers.flat()), { 204: 300 });
		const members = new Set((await ground.stored()).members.map(({ userId }) => userId));
		const everyone = [...isIn];
		crowd.expect(
			'people whose membership is not what they last asked for',
			everyone.filter(([person, wanted]) => members.has(person.id) !== wanted).map(([person]) => person.name),
			[],
		);
		const asked = crowd.order.shuffled(everyone).slice(0, 6);
		const seen = await crowd.atOnce(
			asked.map(
				([person]) =>
					() =>
						ground.opening(person),
			),
		);
		crowd.expect(
			'membership the site shows',
			seen.map(({ viewer }) => viewer?.isMember),
			asked.map(([, wanted]) => wanted),
		);
		await ground.expectCountsToHold();
	},
};

/** A minute that ends inside a burst would give each person a few more posts. */
async function awayFromMinuteEnd(): Promise<void> {
	const left = MINUTE_MS - (Date.now() % MINUTE_MS);
	if (left < BURST_MS) await setTimeout(left);
}

export const spam: Gathering = {
	name: 'spam',
	async play(crowd) {
		const ground = tribeGround(crowd);
		const [quiet, ...spammers] = await crowd.residents(5);
		await ground.post(quiet, 'Good morning');
		await awayFromMinuteEnd();

		const bursts = spammers.flatMap((spammer) =>
			Array.from({ length: 12 }, (_, index) => () => ground.post(spammer, `Buy now ${index}`)),
		);
		const [calm, ...burst] = await crowd.atOnce([() => ground.post(quiet, 'Is this place busy?'), ...bursts]);

		crowd.expect('answer to the one who did not spam', calm.status, 201);
		crowd.expect('answers to the spam', tally(burst), { 201: 20, rate_limited: 28 });
		const refused = burst.filter(({ status }) => status === 429);
		crowd.expect(
			'refusals without a time to come back',
			refused.filter(({ retryAfter }) => !Number(retryAfter)),
			[],
		);
		const { posts } = await ground.stored();
		crowd.expect(
			'posts of each spammer',
			spammers.map(({ id }) => posts.filter(({ authorId }) => authorId === id).length),
			[5, 5, 5, 5],
		);
		await ground.expectCountsToHold();
	},
};
