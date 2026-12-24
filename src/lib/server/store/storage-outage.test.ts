import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_REQUEST_BUDGET_MS } from '#lib/server/http/deadline.ts';
import { type OutageServer, startOutageServer } from '#lib/server/test/outage-server.fixture.ts';
import { STORAGE_ATTEMPTS, STORAGE_WAIT_LIMITS } from './config';
import { classifyS3Error, StoreError } from './errors';
import { createStorageClient } from './index';

const SHORT_WAITS = { connectionTimeout: 200, requestTimeout: 200, socketTimeout: 200 };
const SLOWEST_ACCEPTED_MS = 2_000;
const object = { Bucket: 'bucket', Key: 'showcase/one.txt' };

let storage: OutageServer;
let client: ReturnType<typeof createStorageClient>;

beforeEach(async () => {
	storage = await startOutageServer((_request, response) => {
		response.writeHead(200, { etag: '"v1"', 'content-length': '5' }).end('bytes');
	});
	client = createStorageClient(
		{ endpoint: storage.origin, credentials: { accessKeyId: 'outage-key', secretAccessKey: 'outage-secret' } },
		SHORT_WAITS,
	);
});

afterEach(async () => {
	client.destroy();
	await storage.close();
});

async function readObject(): Promise<string> {
	const answer = await client.send(new GetObjectCommand(object));
	return (await answer.Body?.transformToString()) ?? '';
}

async function failureOf(work: Promise<unknown>): Promise<StoreError> {
	return work.then(
		() => expect.unreachable('the call must fail while storage is down'),
		(error) => classifyS3Error(error),
	);
}

describe('object storage outage', () => {
	it.each([
		['reset', 'unavailable', 503, STORAGE_ATTEMPTS],
		['silent', 'timeout', 504, STORAGE_ATTEMPTS],
		['overloaded', 'unavailable', 503, STORAGE_ATTEMPTS],
		['stalled-body', 'unavailable', 503, 1],
	] as const)('%s: ends as %s after a bounded wait, then the same client recovers', async (mode, kind, status, sent) => {
		storage.fail(mode);
		const started = performance.now();
		const failure = await failureOf(readObject());

		expect(failure).toBeInstanceOf(StoreError);
		expect([failure.kind, failure.toStatus()]).toEqual([kind, status]);
		expect(storage.arrivals).toHaveLength(sent);
		expect(performance.now() - started).toBeLessThan(SLOWEST_ACCEPTED_MS);

		storage.recover();
		expect(await readObject()).toBe('bytes');
		expect(storage.arrivals).toHaveLength(sent + 1);
	});

	it.each([
		['a write', () => new PutObjectCommand({ ...object, Body: 'bytes' })],
		['a check', () => new HeadObjectCommand(object)],
	])('%s against silent storage is bounded too', async (_, command) => {
		storage.fail('silent');
		expect((await failureOf(client.send(command() as HeadObjectCommand))).kind).toBe('timeout');
		expect(storage.arrivals).toHaveLength(STORAGE_ATTEMPTS);
	});

	it('names neither the address nor the credentials in the failure', async () => {
		await storage.close();
		const failure = await failureOf(readObject());
		expect(failure.kind).toBe('unavailable');
		expect(`${failure.message} ${failure.code}`).not.toMatch(/127\.0\.0\.1|outage-(key|secret)/);
	});

	it('spends less than one request budget on all its attempts', () => {
		expect(STORAGE_ATTEMPTS * STORAGE_WAIT_LIMITS.requestTimeout).toBeLessThan(DEFAULT_REQUEST_BUDGET_MS);
		expect(STORAGE_WAIT_LIMITS.connectionTimeout).toBeLessThan(STORAGE_WAIT_LIMITS.requestTimeout);
	});
});
