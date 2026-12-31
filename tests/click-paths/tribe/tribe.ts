import { expect } from '@playwright/test';
import { SITE_ORIGIN } from '../../../scripts/local-world/world-places.ts';
import type { Person } from '../person.ts';
import type { Stage } from '../stage.ts';
import type { WalkedFeature } from '../task.ts';

const TRIBE = /^Tribe: people talk about this page here(, comments: \d+)?$/;
const HIDDEN_NOTICE = 'Something you wrote was hidden. Open it to read the reason and to appeal.';
const TRUSTED = { accountDays: 40, memberDays: 30 };

const seedPage = (stage: Stage) => `/test-seed/${stage.ground}`;
const tribeOf = (stage: Stage) => `test:${stage.ground}`;

async function askSite<Answer>(stage: Stage, person: Person, path: string, body: object): Promise<Answer> {
	const answer = await person.page.request.post(path, {
		headers: { Origin: SITE_ORIGIN, 'X-Requested-With': 'sveltekit' },
		data: { seed: { type: 'test', id: stage.ground }, ...body },
	});
	expect(answer.ok(), `${path} answered ${answer.status()}`).toBe(true);
	return ((await answer.json()) as { data: Answer }).data;
}

const writePost = (stage: Stage, author: Person, body: string) =>
	askSite<{ id: string }>(stage, author, '/api/tribe/posts', { body, clientNonce: crypto.randomUUID() });

const reportPost = (stage: Stage, member: Person, postId: string) =>
	askSite(stage, member, '/api/tribe/reports', { target: { kind: 'post', postId }, reason: 'spam' });

async function atSeed(stage: Stage, ...people: Person[]): Promise<void> {
	await Promise.all(people.map((person) => person.visit(seedPage(stage))));
}

/** A new author whose post three trusted members reported. */
async function hiddenAuthor(stage: Stage): Promise<Person> {
	const members = await stage.people(3, { ...TRUSTED, tribe: tribeOf(stage) });
	const author = await stage.person();
	await atSeed(stage, author, ...members);
	const { id } = await writePost(stage, author, 'Buy my lamp oil');
	for (const member of members) await reportPost(stage, member, id);
	return author;
}

export const tribe: WalkedFeature = {
	name: 'Tribe',
	firstUse: { path: seedPage, opens: TRIBE, opening: 'Opening…', ready: 'Your comment' },
	tasks: [
		{
			name: 'find the tribe of a pattern',
			budget: { clicks: 1, fields: 0 },
			async walk(stage) {
				const reader = await stage.person();
				await reader.visit('/docs/pattern-library/comments');
				await stage.count(reader, async () => {
					await reader.press('button', TRIBE);
					await reader.reads(/The first comment can be yours\.|Members: \d+/);
				});
			},
		},
		{
			name: 'search for a pattern, then find its tribe',
			budget: { clicks: 3, clicksOnPhone: 4, fields: 0 },
			async walk(stage) {
				const reader = await stage.person();
				await reader.visit('/');
				await stage.count(reader, async () => {
					if (stage.way === 'phone') await reader.press('button', 'Open menu');
					await reader.press('button', 'Search');
					await reader.write('Search pages, docs, blog, panels…', 'toasts');
					await reader.press('option', /^Toasts Docs /);
					await reader.press('button', TRIBE);
					await reader.reads(/The first comment can be yours\.|Members: \d+/);
				});
			},
		},
		{
			name: 'post the first comment',
			budget: { clicks: 2, fields: 1 },
			async walk(stage) {
				const author = await stage.person();
				await atSeed(stage, author);
				await stage.count(author, async () => {
					await author.press('button', TRIBE);
					await author.write('Your comment', 'Good evening');
					await author.press('button', 'Post');
					await author.reads('Members: 1');
				});
			},
		},
		{
			name: 'reply, and the first author reads it',
			budget: { clicks: 2, fields: 1 },
			async walk(stage) {
				const [author, replier] = await stage.people(2);
				await atSeed(stage, author, replier);
				await writePost(stage, author, 'Who keeps the light on?');
				await stage.count(replier, async () => {
					await replier.press('button', TRIBE);
					await replier.reads('Who keeps the light on?');
					await replier.write('Your comment', 'I do, on Sundays');
					await replier.press('button', 'Post');
					await replier.reads('Members: 2');
				});
				await author.press('button', TRIBE);
				await author.reads('I do, on Sundays');
			},
		},
		{
			name: 'rate with a critique',
			budget: { clicks: 4, fields: 1 },
			async walk(stage) {
				const critic = await stage.person();
				await atSeed(stage, critic);
				await stage.count(critic, async () => {
					await critic.press('button', TRIBE);
					await critic.press('button', 'Rate');
					await critic.press('radio', '4 out of 5');
					await critic.write('Critique or praise (optional)', 'Clear, but the end is missing');
					await critic.press('button', 'Save rating');
					await critic.reads('Your rating is saved.');
				});
			},
		},
		{
			name: 'report a post, and its author sees that it is hidden',
			budget: { clicks: 4, fields: 0 },
			async walk(stage) {
				const [reporter, ...members] = await stage.people(3, { ...TRUSTED, tribe: tribeOf(stage) });
				const author = await stage.person();
				await atSeed(stage, author, reporter, ...members);
				const { id } = await writePost(stage, author, 'Buy my lamp oil');
				for (const member of members) await reportPost(stage, member, id);
				await stage.count(reporter, async () => {
					await reporter.press('button', TRIBE);
					await reporter.press('button', 'Report this post');
					await reporter.press('radio', 'Spam or advertising');
					await reporter.press('button', 'Send report');
					await reporter.reads('Thank you, your report has arrived.');
				});
				await author.press('button', TRIBE);
				await author.reads(/^Hidden$/);
			},
		},
		{
			name: 'see why a post was hidden',
			budget: { clicks: 2, fields: 0 },
			async walk(stage) {
				const author = await hiddenAuthor(stage);
				await stage.count(author, async () => {
					await author.press('button', TRIBE);
					await author.press('button', 'Why is this hidden?');
					await author.reads('Spam or advertising');
				});
			},
		},
		{
			name: 'appeal',
			budget: { clicks: 3, fields: 1 },
			async walk(stage) {
				const author = await hiddenAuthor(stage);
				await stage.count(author, async () => {
					await author.press('button', TRIBE);
					await author.press('button', 'Why is this hidden?');
					await author.write(/^Why should this be visible again\?/, 'I sell nothing');
					await author.press('button', 'Send appeal');
					await author.reads('Your appeal has arrived and is waiting for a decision.');
				});
			},
		},
		{
			name: 'appeal, starting from the notice',
			budget: { clicks: 3, fields: 1 },
			async walk(stage) {
				const author = await hiddenAuthor(stage);
				await author.visit('/account/overview');
				await stage.count(author, async () => {
					await author.press('link', HIDDEN_NOTICE);
					await author.press('button', 'Why is this hidden?');
					await author.write(/^Why should this be visible again\?/, 'I sell nothing');
					await author.press('button', 'Send appeal');
					await author.reads('Your appeal has arrived and is waiting for a decision.');
				});
				await author.visit('/account/notifications');
				await author.reads(HIDDEN_NOTICE);
				await expect(author.page.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
			},
		},
		{
			name: 'follow',
			budget: { clicks: 2, fields: 0 },
			async walk(stage) {
				const reader = await stage.person();
				await atSeed(stage, reader);
				await stage.count(reader, async () => {
					await reader.press('button', TRIBE);
					await reader.press('button', 'Follow');
					await reader.reads('Unfollow');
				});
			},
		},
		{
			name: 'find your tribes in the account',
			budget: { clicks: 3, clicksOnPhone: 4, fields: 0 },
			async walk(stage) {
				const member = await stage.person({ ...TRUSTED, tribe: tribeOf(stage) });
				await atSeed(stage, member);
				await stage.count(member, async () => {
					if (stage.way === 'phone') await member.press('button', 'Open menu');
					await member.press('button', /^User menu/);
					await member.press('menuitem', 'Account');
					await member.press('tab', 'My tribes');
					await member.reads(`Test seed ${stage.ground}`);
				});
			},
		},
	],
};
