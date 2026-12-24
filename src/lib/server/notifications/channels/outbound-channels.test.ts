import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DELIVERY_BATCH_SIZE,
	DELIVERY_CLAIM_LEASE_MS,
	DELIVERY_DRAIN_BUDGET_MS,
	DELIVERY_SEND_TIMEOUT_MS,
} from '../config';
import { DiscordChannel } from './discord';
import { EmailChannel } from './email';
import { TelegramChannel } from './telegram';

const FUNCTION_CEILING_MS = 60_000;
const channels = [
	['email', new EmailChannel()],
	['telegram', new TelegramChannel()],
	['discord', new DiscordChannel()],
] as const;
const payload = {
	to: 'recipient',
	subject: 'Subject',
	body: '<b>body</b>',
	idempotencyKey: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
};

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const sentRequest = (call: number) => {
	const init = fetchMock.mock.calls[call][1];
	return { headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) };
};

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	vi.stubEnv('RESEND_API_KEY', 'test-key');
	vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
	vi.stubEnv('DISCORD_BOT_TOKEN', 'test-token');
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('outbound channels', () => {
	it.each(
		channels,
	)('%s gives up on a provider that never answers and reports a retryable failure', async (_, channel) => {
		const limits: number[] = [];
		vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
			limits.push(ms);
			return AbortSignal.abort(new DOMException('timed out', 'TimeoutError'));
		});
		fetchMock.mockImplementation(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					if (init?.signal?.aborted) reject(init.signal.reason);
				}),
		);

		expect(await channel.send(payload)).toMatchObject({ success: false, errorCode: 'NETWORK', retryable: true });
		expect(limits).toEqual([DELIVERY_SEND_TIMEOUT_MS]);
	});

	it.each(channels)('%s without its credential fails for good and calls nobody', async (_, channel) => {
		vi.unstubAllEnvs();
		expect(await channel.send(payload)).toMatchObject({ success: false, retryable: false });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each(channels)('%s reports a refused recipient as final and an outage as retryable', async (_, channel) => {
		fetchMock.mockResolvedValueOnce(answer(403, { error_code: 403 }));
		expect(await channel.send(payload)).toMatchObject({ success: false, errorCode: '403', retryable: false });
		fetchMock.mockResolvedValueOnce(answer(503, { error_code: 503 }));
		expect(await channel.send(payload)).toMatchObject({ success: false, errorCode: '503', retryable: true });
	});

	it('email repeats the delivery id as Idempotency-Key and escapes the body', async () => {
		fetchMock.mockResolvedValueOnce(answer(200, { id: 'mail-1' }));
		expect(await new EmailChannel().send(payload)).toEqual({ success: true, providerMessageId: 'mail-1' });
		const { headers, body } = sentRequest(0);
		expect(headers.get('Idempotency-Key')).toBe(payload.idempotencyKey);
		expect(body.html).toContain('&lt;b&gt;body&lt;/b&gt;');
	});

	it('email retries when an earlier attempt with the same key is still in flight', async () => {
		fetchMock.mockResolvedValueOnce(answer(409, { name: 'concurrent_idempotent_requests' }));
		expect(await new EmailChannel().send(payload)).toMatchObject({ errorCode: '409', retryable: true });
		fetchMock.mockResolvedValueOnce(answer(409, { name: 'invalid_idempotent_request' }));
		expect(await new EmailChannel().send(payload)).toMatchObject({ errorCode: '409', retryable: false });
	});

	it('discord sends an enforced nonce within its 25-character limit', async () => {
		fetchMock.mockResolvedValueOnce(answer(200, { id: 'dm-1' })).mockResolvedValueOnce(answer(200, { id: 'msg-1' }));
		expect(await new DiscordChannel().send(payload)).toEqual({ success: true, providerMessageId: 'msg-1' });
		const { body } = sentRequest(1);
		expect(body).toMatchObject({ nonce: '3f2504e04f8941d39a0c0305e', enforce_nonce: true });
	});
});

describe('delivery time limits', () => {
	it('a whole batch of timed-out sends ends inside the claim lease and the sweep function', () => {
		const slowestBatch = DELIVERY_BATCH_SIZE * DELIVERY_SEND_TIMEOUT_MS;
		expect(slowestBatch).toBeLessThan(DELIVERY_CLAIM_LEASE_MS);
		expect(DELIVERY_DRAIN_BUDGET_MS + slowestBatch).toBeLessThan(FUNCTION_CEILING_MS);
	});
});
