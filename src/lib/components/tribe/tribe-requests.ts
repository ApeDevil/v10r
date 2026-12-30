import type { PublicTribePost, TribePostPage } from '#lib/tribe/discussion.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import type { TribeFetch } from './tribe-fetch.ts';

export type TribeRefusalReason =
	| 'age_restricted'
	| 'signed_out'
	| 'rate_limited'
	| 'no_longer_editable'
	| 'post_gone'
	| 'unavailable';

export class TribeRequestError extends Error {
	constructor(readonly reason: TribeRefusalReason) {
		super(`Tribe request refused: ${reason}`);
		this.name = 'TribeRequestError';
	}
}

const REASON_BY_CODE: Record<string, TribeRefusalReason> = {
	age_restricted: 'age_restricted',
	edit_window_over: 'no_longer_editable',
	post_moderated: 'no_longer_editable',
	post_not_found: 'post_gone',
};

async function refusalReason(response: Response): Promise<TribeRefusalReason> {
	if (response.status === 401) return 'signed_out';
	if (response.status === 429) return 'rate_limited';
	const answer = await response.json().catch(() => null);
	return REASON_BY_CODE[answer?.error?.code] ?? 'unavailable';
}

async function dataOf<T>(response: Response): Promise<T> {
	try {
		return (await response.json()).data;
	} catch {
		throw new TribeRequestError('unavailable');
	}
}

const jsonBody = (method: string, payload: object): RequestInit => ({
	method,
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify(payload),
});

const seedQuery = ({ type, id }: TribeSeed) => new URLSearchParams({ type, id });

export function tribeRequests(tribeFetch: TribeFetch) {
	async function send(path: string, init?: RequestInit): Promise<Response> {
		let response: Response;
		try {
			response = await tribeFetch(`/api/tribe${path}`, init);
		} catch {
			throw new TribeRequestError('unavailable');
		}
		if (!response.ok) throw new TribeRequestError(await refusalReason(response));
		return response;
	}

	return {
		async opening(seed: TribeSeed): Promise<TribeOpening> {
			return dataOf(await send(`?${seedQuery(seed)}`));
		},
		async posts(seed: TribeSeed, cursor: string): Promise<TribePostPage> {
			const query = seedQuery(seed);
			query.set('cursor', cursor);
			return dataOf(await send(`/posts?${query}`));
		},
		async newPost(seed: TribeSeed, body: string, clientNonce: string): Promise<PublicTribePost> {
			return dataOf(await send('/posts', jsonBody('POST', { seed, body, clientNonce })));
		},
		async postEdit(id: string, body: string): Promise<PublicTribePost> {
			return dataOf(await send(`/posts/${id}`, jsonBody('PATCH', { body })));
		},
		async postDeletion(id: string): Promise<void> {
			await send(`/posts/${id}`, { method: 'DELETE' });
		},
		async membership(seed: TribeSeed, isMember: boolean): Promise<void> {
			await send('/membership', jsonBody(isMember ? 'POST' : 'DELETE', { seed }));
		},
	};
}
