import { describe, expect, it, vi } from 'vitest';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import type { CritiquePage } from '#lib/tribe/rating.ts';
import type { AuthorDecisionNotice } from '#lib/tribe/reporting.ts';
import { createDemoTribe, type DemoCast, INVENTED_MEMBERS } from './demo-tribe.ts';

const CAST: DemoCast = {
	visitor: 'You',
	posts: [
		{ author: 'Mira', body: 'The lamp gave me goosebumps.' },
		{ author: 'Tom', body: 'Cheap lamps, today only!', role: 'reported' },
		{ author: '', body: 'Read my story instead.', role: 'own-hidden' },
	],
	critiques: [{ author: 'Ife', stars: 4, words: 'A quiet ending.' }],
	laterPosts: [{ author: 'Jonas', body: 'Reading it again tonight.' }],
};
const SEED = { type: 'story', id: 'lighthouse' };

function openDemo() {
	const reader = { isSignedIn: true, hasProvenAge: false };
	const demo = createDemoTribe(CAST, () => reader);
	const ask = async (method: string, path: string, body?: object) => {
		const response = await demo.answer(`/api/tribe${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
		const text = await response.text();
		return { status: response.status, ...(text ? JSON.parse(text) : {}) };
	};
	return {
		demo,
		reader,
		ask,
		opening: async (): Promise<TribeOpening> => (await ask('GET', '?type=story&id=lighthouse')).data,
	};
}

const shownBy = async (opening: Promise<TribeOpening>, author: string) =>
	(await opening).discussion?.posts.find(({ authorName }) => authorName === author);

describe('the demo tribe', () => {
	it('answers without asking the network', async () => {
		const network = vi.spyOn(globalThis, 'fetch');
		const { ask, opening } = openDemo();
		await opening();
		await ask('POST', '/posts', { seed: SEED, body: 'Hello' });
		await ask('PUT', '/rating', { seed: SEED, stars: 5 });
		expect(network).not.toHaveBeenCalled();
		network.mockRestore();
	});

	it('takes a post, lets its author edit and delete it, and keeps the counts right', async () => {
		const { ask, opening } = openDemo();
		expect((await opening()).summary).toMatchObject({ memberCount: INVENTED_MEMBERS + 1, postCount: 2 });
		const { status, data } = await ask('POST', '/posts', { seed: SEED, body: 'Hello' });
		expect([status, data.isOwn, data.body]).toEqual([201, true, 'Hello']);
		await ask('PATCH', `/posts/${data.id}`, { body: 'Hello again' });
		expect((await opening()).discussion?.posts[0]).toMatchObject({ body: 'Hello again', editedAt: expect.any(String) });
		expect((await opening()).summary?.postCount).toBe(3);
		await ask('DELETE', `/posts/${data.id}`);
		expect((await opening()).summary?.postCount).toBe(2);
	});

	it('lets nobody change a post of someone else', async () => {
		const { ask, opening } = openDemo();
		const post = await shownBy(opening(), 'Mira');
		expect((await ask('PATCH', `/posts/${post?.id}`, { body: 'Mine now' })).status).toBe(404);
		expect((await ask('DELETE', `/posts/${post?.id}`)).status).toBe(404);
	});

	it('shows everything to a signed-out reader and refuses every act', async () => {
		const { ask, opening, reader } = openDemo();
		reader.isSignedIn = false;
		const { viewer, discussion } = await opening();
		expect(viewer).toBeNull();
		expect(discussion?.posts.map(({ body, isOwn }) => [isOwn, body === null])).toEqual([
			[false, false],
			[false, false],
			[false, true],
		]);
		expect((await ask('POST', '/posts', { body: 'Hello' })).status).toBe(401);
	});

	it('counts one rating per person, with the critique among the others', async () => {
		const { ask, opening } = openDemo();
		await ask('PUT', '/rating', { seed: SEED, stars: 1 });
		await ask('PUT', '/rating', { seed: SEED, stars: 2, critique: 'Too short.' });
		expect((await opening()).summary).toMatchObject({ ratingCount: 2, averageStars: 3 });
		const { critiques } = (await ask('GET', '/critiques')).data as CritiquePage;
		expect(critiques.map(({ critique, isOwn }) => [critique, isOwn])).toEqual([
			['Too short.', true],
			['A quiet ending.', false],
		]);
		await ask('DELETE', '/rating', { seed: SEED });
		expect((await opening()).summary).toMatchObject({ ratingCount: 1, averageStars: 4 });
	});

	it('raises the age level with the vote that completes it, and then withholds 18+ without a proven age', async () => {
		const { ask, opening, reader } = openDemo();
		await ask('PUT', '/age-vote', { seed: SEED, ageLevel: 12 });
		expect((await opening()).summary?.communityAgeLevel).toBe(12);
		await ask('PUT', '/age-vote', { seed: SEED, ageLevel: 18 });
		expect(await ask('GET', '')).toMatchObject({ status: 403, error: { code: 'age_restricted' } });
		expect((await ask('GET', '/critiques')).status).toBe(403);
		expect((await ask('POST', '/posts', { body: 'Hello' })).status).toBe(403);

		reader.hasProvenAge = true;
		await ask('DELETE', '/age-vote', { seed: SEED });
		expect((await opening()).summary?.communityAgeLevel).toBe(18);
	});

	it('hides a post with the third trusted report, once per person', async () => {
		const { ask, opening } = openDemo();
		const reported = await shownBy(opening(), 'Tom');
		const report = { seed: SEED, target: { kind: 'post', postId: reported?.id }, reason: 'spam' };
		expect((await ask('POST', '/reports', report)).data).toEqual({ alreadyReported: false });
		expect(await shownBy(opening(), 'Tom')).toMatchObject({ status: 'hidden', body: null });
		expect((await ask('POST', '/reports', report)).data).toEqual({ alreadyReported: true });
	});

	it('gives the report of someone who just joined no weight', async () => {
		const { ask, opening } = openDemo();
		await ask('DELETE', '/membership', { seed: SEED });
		expect((await opening()).viewer?.isMember).toBe(false);
		await ask('POST', '/membership', { seed: SEED });
		const reported = await shownBy(opening(), 'Tom');
		await ask('POST', '/reports', { target: { kind: 'post', postId: reported?.id }, reason: 'spam' });
		expect(await shownBy(opening(), 'Tom')).toMatchObject({ status: 'visible' });
	});

	it('explains the hidden post to its author and takes one appeal', async () => {
		const { ask, opening } = openDemo();
		const own = await shownBy(opening(), 'You');
		expect(own).toMatchObject({ status: 'hidden', body: 'Read my story instead.' });
		const notice = async () =>
			(await ask('GET', `/decisions?kind=post&postId=${own?.id}`)).data as AuthorDecisionNotice;
		const { decisionId, reason, isAutomatic, appeal } = await notice();
		expect([reason, isAutomatic, appeal]).toEqual(['spam', true, 'available']);
		expect((await ask('POST', '/appeals', { decisionId, appeal: 'It was a joke.' })).status).toBe(204);
		expect((await notice()).appeal).toBe('open');
		expect((await ask('POST', '/appeals', { decisionId, appeal: 'Again.' })).status).toBe(409);
	});

	it('sends a follower one notice until the next visit', async () => {
		const { ask, demo, opening } = openDemo();
		expect(demo.letMemberWrite()).toBe('not_following');
		await ask('PUT', '/follow', { seed: SEED, isFollowing: true });
		expect([demo.letMemberWrite(), demo.letMemberWrite()]).toEqual(['sent', 'waiting']);
		await opening();
		expect(demo.letMemberWrite()).toBe('sent');
	});
});
