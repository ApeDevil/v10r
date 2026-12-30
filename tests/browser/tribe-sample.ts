import type { Page } from '@playwright/test';
import type { PublicTribePost } from '../../src/lib/tribe/discussion.ts';
import type { TribeOpening } from '../../src/lib/tribe/opening.ts';

const POSTS_PER_PAGE = 2;

type Refusal = [status: number, code: string];

export interface TribeSample {
	requests: string[];
	posts: PublicTribePost[];
	refuseNext: Refusal | null;
}

interface SampleOptions {
	isSignedIn?: boolean;
	posts?: PublicTribePost[];
}

export const samplePost = (id: string, change: Partial<PublicTribePost> = {}): PublicTribePost => ({
	id,
	authorName: 'Ada',
	isOwn: false,
	body: `Words of ${id}`,
	status: 'visible',
	createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
	editedAt: null,
	...change,
});

export async function serveTribe(
	page: Page,
	{ isSignedIn = true, posts = [] }: SampleOptions = {},
): Promise<TribeSample> {
	const sample: TribeSample = { requests: [], posts, refuseNext: null };
	let isMember = false;

	const pageFrom = (start: number) => ({
		posts: sample.posts.slice(start, start + POSTS_PER_PAGE),
		nextCursor: sample.posts.length > start + POSTS_PER_PAGE ? String(start + POSTS_PER_PAGE) : null,
	});
	const opening = (): TribeOpening => ({
		summary:
			sample.posts.length === 0
				? null
				: {
						memberCount: isMember ? 2 : 1,
						postCount: sample.posts.length,
						ratingCount: 0,
						averageStars: null,
						communityAgeLevel: 0,
						lastActivityAt: sample.posts[0].createdAt,
					},
		viewer: isSignedIn ? { isMember, isFollowing: false, stars: null, ageVote: null } : null,
		discussion: pageFrom(0),
	});

	await page.route('**/api/tribe**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		sample.requests.push(`${request.method()} ${url.pathname}${url.search}`);
		if (sample.refuseNext) {
			const [status, code] = sample.refuseNext;
			sample.refuseNext = null;
			return route.fulfill({ status, json: { error: { code, message: '' } } });
		}
		const id = url.pathname.match(/\/posts\/(.+)$/)?.[1];
		switch (`${request.method()} ${id ? '/posts/id' : url.pathname.replace('/api/tribe', '')}`) {
			case 'GET ':
				return route.fulfill({ json: { data: opening() } });
			case 'GET /posts':
				return route.fulfill({ json: { data: pageFrom(Number(url.searchParams.get('cursor'))) } });
			case 'POST /posts': {
				const written = samplePost(`own-${sample.posts.length}`, {
					authorName: 'You',
					isOwn: true,
					body: request.postDataJSON().body,
					createdAt: new Date().toISOString(),
				});
				sample.posts = [written, ...sample.posts];
				isMember = true;
				return route.fulfill({ status: 201, json: { data: written } });
			}
			case 'PATCH /posts/id': {
				const edited = {
					...(sample.posts.find((post) => post.id === id) as PublicTribePost),
					body: request.postDataJSON().body,
					editedAt: new Date().toISOString(),
				};
				sample.posts = sample.posts.map((post) => (post.id === id ? edited : post));
				return route.fulfill({ json: { data: edited } });
			}
			case 'DELETE /posts/id':
				sample.posts = sample.posts.filter((post) => post.id !== id);
				return route.fulfill({ status: 204 });
			case 'POST /membership':
			case 'DELETE /membership':
				isMember = request.method() === 'POST';
				return route.fulfill({ status: 204 });
			default:
				return route.fulfill({ status: 500, json: { error: { code: 'unexpected', message: request.url() } } });
		}
	});
	return sample;
}
