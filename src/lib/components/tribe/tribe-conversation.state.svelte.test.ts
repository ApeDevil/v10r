import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicTribePost } from '#lib/tribe/discussion.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import { TribeConversation } from './tribe-conversation.state.svelte.ts';

const seed = { type: 'pattern', id: 'comments' };

const post = (id: string): PublicTribePost => ({
	id,
	authorName: 'Ada',
	isOwn: true,
	body: `text of ${id}`,
	status: 'visible',
	createdAt: '2026-12-29T10:00:00.000Z',
	editedAt: null,
});

const opening = (ids: string[], nextCursor: string | null = null): TribeOpening => ({
	summary: {
		memberCount: 1,
		postCount: ids.length,
		ratingCount: 0,
		averageStars: null,
		communityAgeLevel: 0,
		lastActivityAt: '2026-12-29T10:00:00.000Z',
	},
	viewer: { isMember: true, isFollowing: false, stars: null, ageVote: null },
	discussion: { posts: ids.map(post), nextCursor },
});

const answer = (data: unknown) => Response.json({ data });
const refuse = (status: number, code: string) => Response.json({ error: { code, message: '' } }, { status });

type Answer = Response | Error;

function serve(...answers: Answer[]) {
	const requests: { method: string; url: string; body: unknown }[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, init?: RequestInit) => {
			requests.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : null });
			const next = answers.shift();
			if (!next) throw new Error(`unexpected request: ${url}`);
			if (next instanceof Error) throw next;
			return next;
		}),
	);
	return requests;
}

const ids = (conversation: TribeConversation) => conversation.posts.map(({ id }) => id);

async function opened(...answers: Answer[]) {
	const requests = serve(answer(opening(['b', 'a'], 'older')), ...answers);
	const conversation = new TribeConversation(seed);
	await conversation.load();
	requests.length = 0;
	return { conversation, requests };
}

afterEach(() => vi.unstubAllGlobals());

describe('TribeConversation', () => {
	it('asks nothing until it is loaded, then once', async () => {
		const requests = serve(answer(opening(['a'])));
		const conversation = new TribeConversation(seed);
		expect(conversation.phase).toBe('loading');
		expect(requests).toEqual([]);
		await conversation.load();
		expect(conversation.phase).toBe('ready');
		expect(requests).toEqual([{ method: 'GET', url: '/api/tribe?type=pattern&id=comments', body: null }]);
	});

	it.each([
		[refuse(403, 'age_restricted'), 'age_restricted'],
		[refuse(403, 'action_not_enabled'), 'failed'],
		[new Response('<html>', { status: 502 }), 'failed'],
		[new Response('<html>', { status: 200 }), 'failed'],
		[new TypeError('offline'), 'failed'],
	])('turns the first answer %o into the state %s', async (first, phase) => {
		serve(first);
		const conversation = new TribeConversation(seed);
		await conversation.load();
		expect(conversation.phase).toBe(phase);
	});

	it('withholds what it already showed once the seed is age restricted', async () => {
		const { conversation } = await opened(refuse(403, 'age_restricted'));
		await conversation.load();
		expect(conversation.phase).toBe('age_restricted');
		expect(conversation.opening).toBeNull();
		expect(conversation.posts).toEqual([]);
	});

	it('keeps what it showed when a repeated read fails, and says so', async () => {
		const { conversation } = await opened(new TypeError('offline'));
		await conversation.load();
		expect(ids(conversation)).toEqual(['b', 'a']);
		expect(conversation.notice).toBe('outdated');
	});

	it('repeats a post with the same nonce until it succeeds, and with a new one for other words', async () => {
		const { conversation, requests } = await opened(
			new TypeError('offline'),
			new TypeError('offline'),
			answer(post('c')),
			answer(opening(['c', 'b', 'a'])),
			new TypeError('offline'),
		);
		conversation.draft = ' first ';
		expect(await conversation.post()).toBe(false);
		expect(conversation.draft).toBe(' first ');
		conversation.draft = 'second';
		await conversation.post();
		expect(await conversation.post()).toBe(true);
		expect(conversation.draft).toBe('');
		conversation.draft = 'second';
		await conversation.post();

		const nonces = requests.flatMap(({ method, body }) =>
			method === 'POST' ? [(body as { clientNonce: string }).clientNonce] : [],
		);
		expect(nonces[0]).not.toBe(nonces[1]);
		expect(nonces[1]).toBe(nonces[2]);
		expect(nonces[2]).not.toBe(nonces[3]);
		expect(requests[0].body).toMatchObject({ seed, body: 'first' });
	});

	it('uses a new nonce when the post of the old one was deleted since', async () => {
		const { conversation, requests } = await opened(refuse(404, 'post_not_found'), new TypeError('offline'));
		conversation.draft = 'words';
		await conversation.post();
		await conversation.post();
		const [first, second] = requests.map(({ body }) => (body as { clientNonce: string }).clientNonce);
		expect(first).not.toBe(second);
	});

	it.each([
		[refuse(401, 'unauthorized'), 'signed_out'],
		[refuse(429, 'rate_limited'), 'rate_limited'],
		[refuse(500, 'internal'), 'unavailable'],
	])('keeps the words when a post is refused with %o and says %s', async (refusal, notice) => {
		const { conversation } = await opened(refusal);
		conversation.draft = 'words';
		expect(await conversation.post()).toBe(false);
		expect(conversation.draft).toBe('words');
		expect(conversation.notice).toBe(notice);
	});

	it('sends one request while another is under way', async () => {
		const { conversation, requests } = await opened(answer(post('c')), answer(opening(['c'])));
		conversation.draft = 'words';
		const both = await Promise.all([conversation.post(), conversation.post()]);
		expect(both).toEqual([true, false]);
		expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1);
	});

	it('adds an older page, and keeps it across a refresh', async () => {
		const { conversation, requests } = await opened(
			answer({ posts: [post('a'), post('0')], nextCursor: null }),
			answer(opening(['c', 'b'], 'next')),
			answer({ posts: [post('a'), post('0')], nextCursor: null }),
		);
		await conversation.loadOlder();
		expect(ids(conversation)).toEqual(['b', 'a', '0']);
		expect(conversation.hasOlderPosts).toBe(false);
		await conversation.load();
		expect(ids(conversation)).toEqual(['c', 'b', 'a', '0']);
		expect(requests.map(({ url }) => url)).toEqual([
			'/api/tribe/posts?type=pattern&id=comments&cursor=older',
			'/api/tribe?type=pattern&id=comments',
			'/api/tribe/posts?type=pattern&id=comments&cursor=next',
		]);
	});

	it('edits in place, and says when the time for it is over', async () => {
		const { conversation } = await opened(answer({ ...post('a'), body: 'new words' }), refuse(409, 'edit_window_over'));
		expect(await conversation.edit('a', 'new words ')).toBe(true);
		expect(conversation.posts.map(({ body }) => body)).toEqual(['text of b', 'new words']);
		expect(await conversation.edit('b', 'late')).toBe(false);
		expect(conversation.notice).toBe('no_longer_editable');
	});

	it('reads the tribe again after leaving and after deleting', async () => {
		const { conversation, requests } = await opened(
			new Response(null, { status: 204 }),
			answer(opening(['b', 'a'])),
			new Response(null, { status: 204 }),
			answer(opening(['a'])),
		);
		await conversation.setMembership(false);
		await conversation.remove('b');
		expect(ids(conversation)).toEqual(['a']);
		expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
			'DELETE /api/tribe/membership',
			'GET /api/tribe?type=pattern&id=comments',
			'DELETE /api/tribe/posts/b',
			'GET /api/tribe?type=pattern&id=comments',
		]);
	});
});
