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
