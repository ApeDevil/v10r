import type { PublicTribePost } from '#lib/tribe/discussion.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import {
	requestMembership,
	requestNewPost,
	requestOpening,
	requestPostDeletion,
	requestPostEdit,
	requestPosts,
	type TribeRefusalReason,
	TribeRequestError,
} from './tribe-requests.ts';

export type TribeConversationPhase = 'loading' | 'ready' | 'age_restricted' | 'failed';

export type TribeNotice = TribeRefusalReason | 'outdated';

const reasonOf = (cause: unknown): TribeRefusalReason =>
	cause instanceof TribeRequestError ? cause.reason : 'unavailable';

export class TribeConversation {
	phase = $state<TribeConversationPhase>('loading');
	opening = $state.raw<TribeOpening | null>(null);
	posts = $state.raw<PublicTribePost[]>([]);
	draft = $state('');
	isBusy = $state(false);
	notice = $state<TribeNotice | null>(null);

	#nextCursor = $state<string | null>(null);
	#loadedPages = 1;
	#latestRead = 0;
	#attempt: { body: string; clientNonce: string } | null = null;

	constructor(readonly seed: TribeSeed) {}

	get hasOlderPosts(): boolean {
		return this.#nextCursor !== null;
	}

	load = async (): Promise<void> => {
		const read = ++this.#latestRead;
		if (!this.opening) this.phase = 'loading';
		this.notice = null;
		try {
			const opening = await requestOpening(this.seed);
			let posts = opening.discussion?.posts ?? [];
			let cursor = opening.discussion?.nextCursor ?? null;
			let pages = 1;
			while (cursor && pages < this.#loadedPages && read === this.#latestRead) {
				const page = await requestPosts(this.seed, cursor);
				posts = [...posts, ...page.posts];
				cursor = page.nextCursor;
				pages++;
			}
			if (read !== this.#latestRead) return;
			this.opening = opening;
			this.posts = posts;
			this.#nextCursor = cursor;
			this.#loadedPages = pages;
			this.phase = 'ready';
		} catch (cause) {
			if (read !== this.#latestRead) return;
			if (reasonOf(cause) === 'age_restricted') this.#withhold();
			else if (this.opening) this.notice = 'outdated';
			else this.phase = 'failed';
		}
	};

	loadOlder = (): Promise<boolean> =>
		this.#act(async () => {
			const cursor = this.#nextCursor;
			if (!cursor) return;
			const read = this.#latestRead;
			const page = await requestPosts(this.seed, cursor);
			if (read !== this.#latestRead) return;
			const shown = new Set(this.posts.map(({ id }) => id));
			this.posts = [...this.posts, ...page.posts.filter(({ id }) => !shown.has(id))];
			this.#nextCursor = page.nextCursor;
			this.#loadedPages++;
		});

	post = (): Promise<boolean> =>
		this.#act(async () => {
			const body = this.draft.trim();
			if (!body) return;
			if (this.#attempt?.body !== body) this.#attempt = { body, clientNonce: crypto.randomUUID() };
			await requestNewPost(this.seed, body, this.#attempt.clientNonce).catch((cause) => {
				if (reasonOf(cause) === 'post_gone') this.#attempt = null;
				throw cause;
			});
			this.#attempt = null;
			this.draft = '';
			await this.load();
		});

	edit = (id: string, body: string): Promise<boolean> =>
		this.#act(async () => {
			const edited = await requestPostEdit(id, body.trim());
			this.posts = this.posts.map((post) => (post.id === id ? edited : post));
		});

	remove = (id: string): Promise<boolean> =>
		this.#act(async () => {
			await requestPostDeletion(id);
			await this.load();
		});

	setMembership = (isMember: boolean): Promise<boolean> =>
		this.#act(async () => {
			await requestMembership(this.seed, isMember);
			await this.load();
		});

	#withhold(): void {
		this.opening = null;
		this.posts = [];
		this.#nextCursor = null;
		this.phase = 'age_restricted';
	}

	async #act(work: () => Promise<void>): Promise<boolean> {
		if (this.isBusy) return false;
		this.isBusy = true;
		this.notice = null;
		try {
			await work();
			return true;
		} catch (cause) {
			const reason = reasonOf(cause);
			if (reason === 'age_restricted') this.#withhold();
			else this.notice = reason;
			return false;
		} finally {
			this.isBusy = false;
		}
	}
}
