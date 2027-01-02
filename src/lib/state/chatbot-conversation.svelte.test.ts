/**
 * The embedded host — a page showing the thread in place of the dock (the chatbot
 * showcase's example). What a browser test cannot pin reliably:
 *   - `open()` readies the thread without docking it while a host is attached;
 *   - a turn sent from the page parks the thread (`minimized`) so the sidebar and the
 *     bubble offer it back once the visitor leaves;
 *   - the release restores the dock's behaviour.
 * `browser` is mocked true so the mutators run; the AI SDK client is a stub.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

const sendMessage = vi.fn();
vi.mock('./chat-client', () => ({
	Chat: class {
		messages: unknown[] = [];
		status = 'ready';
		sendMessage = sendMessage;
		stop = vi.fn();
		clearError = vi.fn();
	},
	DefaultChatTransport: class {},
}));

const { chatbotConversation } = await import('./chatbot-conversation.svelte');

beforeEach(() => {
	vi.stubGlobal('sessionStorage', {
		getItem: () => null,
		setItem: () => undefined,
		removeItem: () => undefined,
	});
	vi.stubGlobal('fetch', vi.fn());
	chatbotConversation.setUser('user_1');
});

afterEach(() => {
	chatbotConversation.reset();
	chatbotConversation.embedded = false;
	sendMessage.mockClear();
	vi.unstubAllGlobals();
});

describe('embedded host', () => {
	it('readies the thread on open() without docking it while a host is attached', async () => {
		const release = chatbotConversation.attachEmbeddedHost();
		expect(chatbotConversation.embedded).toBe(true);

		await chatbotConversation.open();
		expect(chatbotConversation.chat).not.toBeNull();
		expect(chatbotConversation.phase).toBe('closed');

		release();
		expect(chatbotConversation.embedded).toBe(false);
		await chatbotConversation.open();
		expect(chatbotConversation.phase).toBe('open');
	});

	it('parks a thread the page started, so the visitor finds it after leaving', async () => {
		chatbotConversation.attachEmbeddedHost();
		await chatbotConversation.submit('How does grounding work?');
		expect(sendMessage).toHaveBeenCalledTimes(1);
		expect(chatbotConversation.phase).toBe('minimized');
	});

	it('never minimizes an open dock from Ctrl+J while a host is attached, and reset() keeps the host', async () => {
		await chatbotConversation.open();
		expect(chatbotConversation.phase).toBe('open');
		const release = chatbotConversation.attachEmbeddedHost();
		chatbotConversation.toggle();
		expect(chatbotConversation.phase).toBe('open');

		chatbotConversation.reset();
		expect(chatbotConversation.embedded).toBe(true);
		release();
	});
});

describe('the account behind the thread', () => {
	it.each([undefined, 'user_2'])('ends the live thread when the account becomes %s', async (next) => {
		await chatbotConversation.open();
		await chatbotConversation.submit('Something only user_1 may read');
		expect(chatbotConversation.setUser(next)).toBe(true);
		expect(chatbotConversation.chat).toBeNull();
		expect(chatbotConversation.phase).toBe('closed');
		expect(chatbotConversation.gate).toBe(next ? 'ok' : 'auth_required');
	});

	it('keeps the thread when the same account is stated again', async () => {
		await chatbotConversation.open();
		expect(chatbotConversation.setUser('user_1')).toBe(false);
		expect(chatbotConversation.chat).not.toBeNull();
		expect(chatbotConversation.phase).toBe('open');
	});
});

describe('an account that leaves while its request is on the way', () => {
	it.each([undefined, 'user_2'])('never shows its stored conversation to %s', async (next) => {
		let arrive!: (response: Response) => void;
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise<Response>((resolve) => (arrive = resolve))),
		);
		await chatbotConversation.open();
		const adopting = chatbotConversation.adoptConversation('conv_1');
		chatbotConversation.setUser(next);
		arrive(Response.json({ data: { messages: [{ id: 'm1', role: 'user', content: 'private' }] } }));

		await expect(adopting).resolves.toBe(false);
		expect(chatbotConversation.conversationId).toBeUndefined();
		expect(chatbotConversation.chat?.messages ?? []).toEqual([]);
	});

	it.each([undefined, 'user_2'])('never sends its question as %s', async (next) => {
		const asking = chatbotConversation.submit('private question');
		chatbotConversation.setUser(next);
		await asking;
		expect(sendMessage).not.toHaveBeenCalled();
	});
});

describe('resuming a stored thread', () => {
	it.each([
		{ status: 404, kept: false },
		{ status: 401, kept: false },
		{ status: 503, kept: true },
		{ status: 429, kept: true },
	])('answers $status by keeping the thread: $kept', async ({ status, kept }) => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('{}', { status })),
		);
		chatbotConversation.conversationId = 'conv_1';

		await chatbotConversation.open();

		expect(fetch).toHaveBeenCalledTimes(1);
		expect(chatbotConversation.conversationId).toBe(kept ? 'conv_1' : undefined);
	});
});

describe('a full page load', () => {
	const loadPage = async () => {
		vi.resetModules();
		const next = (await import('./chatbot-conversation.svelte')).chatbotConversation;
		next.setUser('user_1');
		next.hydratePointer();
		return next;
	};

	beforeEach(() => {
		const stored = new Map<string, string>();
		vi.stubGlobal('sessionStorage', {
			getItem: (key: string) => stored.get(key) ?? null,
			setItem: (key: string, value: string) => stored.set(key, value),
			removeItem: (key: string) => stored.delete(key),
		});
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ data: { messages: [{ id: 'm1', role: 'user', content: 'Hello' }] } })),
		);
	});

	it('brings an open thread back open, with its messages', async () => {
		await chatbotConversation.open();
		await chatbotConversation.adoptConversation('conv_1');
		const next = await loadPage();
		expect(next.phase).toBe('open');
		await vi.waitFor(() => expect(next.chat?.messages).toHaveLength(1));
	});

	it('brings a minimized thread back minimized, without reading it', async () => {
		await chatbotConversation.open();
		await chatbotConversation.adoptConversation('conv_1');
		chatbotConversation.minimize();
		vi.mocked(fetch).mockClear();
		const next = await loadPage();
		expect(next.phase).toBe('minimized');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('leaves a closed thread closed', async () => {
		await chatbotConversation.open();
		await chatbotConversation.adoptConversation('conv_1');
		chatbotConversation.close();
		expect((await loadPage()).phase).toBe('closed');
	});

	it('never parks a thread that is already open when the account is stated again', async () => {
		await chatbotConversation.open();
		await chatbotConversation.adoptConversation('conv_1');
		chatbotConversation.hydratePointer();
		expect(chatbotConversation.phase).toBe('open');
	});
});
