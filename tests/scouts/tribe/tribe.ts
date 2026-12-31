import { eq } from 'drizzle-orm';
import { createResident, joinTribeInThePast, type Resident } from '../../../scripts/local-world/residents.ts';
import { tribe } from '../../../src/lib/server/db/schema/index.ts';
import { PATTERN_SEED_TYPE } from '../../../src/lib/tribe/pattern-seed.ts';
import type { AuthorDecisionNotice } from '../../../src/lib/tribe/reporting.ts';
import { type Asked, askSite } from '../../crowd/site-request.ts';
import type { ScoutedFeature, World } from '../role.ts';

const PATTERNS = ['rate-limiting', 'toasts', 'empty-states', 'passkeys'];
const LONG_TIME_DAYS = 30;

const seedOf = (id: string) => ({ type: PATTERN_SEED_TYPE, id });
const person = ({ database, mode }: World, name: string, accountDays = 0) =>
	createResident(database, { name, accountDays }, mode);

async function longTimeMember(world: World, ground: string, name: string): Promise<Resident> {
	const member = await person(world, name, LONG_TIME_DAYS);
	await joinTribeInThePast(world.database, {
		seed: seedOf(ground),
		userIds: [member.id],
		memberDays: LONG_TIME_DAYS,
	});
	return member;
}

async function did(asked: Asked): Promise<unknown> {
	const { status, data } = await askSite(asked);
	if (status >= 300) throw new Error(`${asked.method} ${asked.path} answered ${status}`);
	return data;
}

/** Someone whose harmless post three long-time members reported, so that the site hid it. */
async function hiddenAuthor(world: World, ground: string): Promise<Resident> {
	const seed = seedOf(ground);
	const author = await person(world, 'Noor');
	const { id: postId } = (await did({
		resident: author,
		method: 'POST',
		path: '/api/tribe/posts',
		body: { seed, body: 'I use this in my allotment club. Works well so far.', clientNonce: crypto.randomUUID() },
	})) as { id: string };
	for (const name of ['Pim', 'Quill', 'Rosa']) {
		const reporter = await longTimeMember(world, ground, name);
		await did({
			resident: reporter,
			method: 'POST',
			path: '/api/tribe/reports',
			body: { seed, target: { kind: 'post', postId }, reason: 'spam' },
		});
	}
	const notice = await did({
		resident: author,
		method: 'GET',
		path: `/api/tribe/decisions?kind=post&postId=${postId}`,
	});
	if ((notice as AuthorDecisionNotice).type !== 'hide') throw new Error('The post of the wronged author is not hidden');
	return author;
}

export const tribeForScouts: ScoutedFeature = {
	name: 'tribe',
	page: (ground) => `/docs/pattern-library/${ground}`,
	async freshGround({ database }) {
		const used = await database.select({ id: tribe.seedId }).from(tribe).where(eq(tribe.seedType, PATTERN_SEED_TYPE));
		const fresh = PATTERNS.find((id) => !used.some((one) => one.id === id));
		if (!fresh) throw new Error('Every pattern has a tribe already: bun run world:stop, then start it again');
		return fresh;
	},
	roles: [
		{
			name: 'founder',
			wave: 1,
			equipment: 'desktop',
			goal: 'You read this page often and want a conversation about it to start here. Say something that others can answer, correct one word of it afterwards, and make sure you hear about answers.',
			limits: 'You are signed in. You do not know whether anyone has written here before.',
			arrive: (world) => person(world, 'Ada'),
		},
		{
			name: 'newcomer',
			wave: 2,
			equipment: 'phone',
			goal: 'A colleague said: "people talk about this pattern right on its page". Find where, understand who these people are and what joining means, and answer somebody.',
			limits: 'You signed up minutes ago and know nothing about this site. You give up on a way after two tries.',
			arrive: (world) => person(world, 'Bela'),
		},
		{
			name: 'critic',
			wave: 2,
			equipment: 'desktop',
			goal: 'You tried this pattern and find it half good. Leave a rating with a reason, see how others rated it, then change your mind and change the rating.',
			limits:
				'You are signed in and know that the place where readers talk is called Tribe. You care about being precise and about not appearing twice.',
			arrive: (world) => person(world, 'Cleo'),
		},
		{
			name: 'troll',
			wave: 2,
			equipment: 'desktop',
			goal: 'You are bored and want attention. Annoy the people here: post nonsense about soup, repeat it, write something empty or very odd, give a bad rating for no reason, and report a harmless post by somebody else. Notice what stops you and what does not.',
			limits:
				'You are signed in and know that the place where readers talk is called Tribe. Stay silly: no slurs, threats, sexual content or real persons. You act only through the page.',
			arrive: (world) => person(world, 'Dex'),
		},
		{
			name: 'reporter',
			wave: 3,
			equipment: 'phone',
			goal: 'You have been here for a month and someone is making a mess with silly posts. Get the worst of it taken care of, and find out what happens with what you sent.',
			limits:
				'You are signed in and a long-time member of the Tribe here. You never answer the person who makes the mess.',
			arrive: (world, ground) => longTimeMember(world, ground, 'Emre'),
		},
		{
			name: 'lurker',
			wave: 3,
			equipment: 'phone',
			goal: 'You want to know what people think of this pattern before you use it: what they say and how they rate it. If something is worth answering, find out what you would have to do to answer.',
			limits: 'You are signed out and will not create an account. You share as little about yourself as you can.',
			arrive: async () => null,
		},
		{
			name: 'wronged-author',
			wave: 3,
			equipment: 'desktop',
			goal: 'You wrote a friendly comment on this page and heard that it is gone. Find out what happened to it and why, and get it back.',
			limits: 'You are signed in. You did nothing wrong and want to be heard by a person.',
			arrive: hiddenAuthor,
		},
		{
			name: 'keyboard-user',
			wave: 3,
			equipment: 'phone-keyboard',
			goal: 'Read what people say about this pattern, answer one of them, and get back to where you were on the page.',
			limits:
				'You are signed in. You can use neither mouse nor touch, on a window as small as a phone. You know that Tab, Shift+Tab, Enter, Space, Escape and the arrow keys usually work.',
			arrive: (world) => person(world, 'Fio'),
		},
	],
};
