import { beforeEach, describe, expect, it, vi } from 'vitest';

const SECRET = 'synthetic-webhook-secret';
const settings = vi.hoisted(() => ({}) as Record<string, string | undefined>);
const telegram = vi.hoisted(() => ({
	linkTelegramAccount: vi.fn(async () => ({ status: 'linked', userId: 'usr_1' })),
	sendChannelTest: vi.fn(async () => 'accepted'),
	sendTelegramMessage: vi.fn(async () => {}),
}));

vi.mock('$app/env/private', async () =>
	(await import('#lib/server/test/env-mock.ts')).envModule((name) =>
		name.startsWith('TELEGRAM_') ? settings[name] : process.env[name],
	),
);
vi.mock('#lib/server/notifications/index.ts', () => telegram);
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
}));

const { POST } = await import('./+server');

const deliver = (secret?: string) =>
	POST({
		request: new Request('https://www.v10r.test/api/webhooks/telegram', {
			method: 'POST',
			headers: secret === undefined ? {} : { 'x-telegram-bot-api-secret-token': secret },
			body: JSON.stringify({ message: { text: '/start link-token', chat: { id: 7 }, from: { username: 'someone' } } }),
		}),
		locals: { clientIp: '203.0.113.9' },
	} as unknown as Parameters<typeof POST>[0]);

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(settings, { TELEGRAM_BOT_TOKEN: 'synthetic-bot-token', TELEGRAM_WEBHOOK_SECRET: SECRET });
});

describe('a Telegram delivery', () => {
	it('with the secret links the chat and sends it the test message', async () => {
		expect((await deliver(SECRET)).status).toBe(200);
		expect(telegram.linkTelegramAccount).toHaveBeenCalledWith({
			token: 'link-token',
			chatId: '7',
			username: 'someone',
		});
		expect(telegram.sendChannelTest).toHaveBeenCalledWith('usr_1', 'telegram');
	});

	it.each([
		['no secret', undefined, SECRET, 401],
		['another secret', 'guessed', SECRET, 401],
		['no secret while none is configured', undefined, undefined, 503],
		['any secret while none is configured', 'guessed', undefined, 503],
	])('with %s links nothing and sends no message', async (_what, sent, configured, status) => {
		settings.TELEGRAM_WEBHOOK_SECRET = configured;
		expect((await deliver(sent)).status).toBe(status);
		expect(telegram.linkTelegramAccount).not.toHaveBeenCalled();
		expect(telegram.sendChannelTest).not.toHaveBeenCalled();
		expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
	});
});
