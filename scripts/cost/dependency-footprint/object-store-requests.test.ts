import { createHash, createHmac } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import {
	DeleteObjectCommand,
	DeleteObjectsCommand,
	GetObjectCommand,
	HeadBucketCommand,
	HeadObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { classifyS3Error } from '#lib/server/store/errors.ts';
import { type ObjectStoreAccount, objectStoreClient, presignObjectUrl } from './object-store-requests.ts';

const credentials = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' };
const BUCKET = 'test-bucket';

interface Exchange {
	method: string;
	url: string;
	headers: IncomingHttpHeaders;
	body: Buffer;
}
interface Answer {
	status?: number;
	headers?: Record<string, string>;
	body?: string | Buffer;
}

let server: Server;
let native: ReturnType<typeof objectStoreClient>;
let sdk: S3Client;
let received: Exchange[] = [];
let answer: (exchange: Exchange, count: number) => Answer | 'hang-up' | 'silence';

beforeAll(async () => {
	server = createServer((request, response) => {
		const chunks: Buffer[] = [];
		request.on('data', (chunk) => chunks.push(chunk));
		request.on('end', () => {
			const exchange = {
				method: request.method ?? '',
				url: request.url ?? '',
				headers: request.headers,
				body: Buffer.concat(chunks),
			};
			received.push(exchange);
			const reply = answer(exchange, received.length);
			if (reply === 'silence') return;
			if (reply === 'hang-up') return void request.socket.destroy();
			response.writeHead(reply.status ?? 200, reply.headers);
			response.end(reply.body);
		});
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	native = objectStoreClient({ bucketUrl: `${endpoint}/${BUCKET}`, region: 'auto', ...credentials });
	sdk = new S3Client({ region: 'auto', endpoint, forcePathStyle: true, credentials });
});

afterAll(() => {
	sdk.destroy();
	server.closeAllConnections();
	server.close();
});

beforeEach(() => {
	received = [];
	answer = () => ({});
});

describe('presigned addresses', () => {
	const signingDate = new Date('2026-12-24T09:00:00Z');
	const remote: ObjectStoreAccount = {
		bucketUrl: `https://${BUCKET}.account.r2.cloudflarestorage.com`,
		region: 'auto',
		...credentials,
	};
	const remoteSdk = new S3Client({ region: 'auto', endpoint: 'https://account.r2.cloudflarestorage.com', credentials });
	const REQUIRED = ['Algorithm', 'Credential', 'Date', 'Expires', 'SignedHeaders', 'Signature'].map(
		(n) => `X-Amz-${n}`,
	);
	const queryAddedBySdk = (url: string) =>
		Object.fromEntries([...new URL(url).searchParams].filter(([name]) => !REQUIRED.includes(name)));

	it("matches the signature of Amazon's published example", () => {
		const url = presignObjectUrl(
			{
				bucketUrl: 'https://examplebucket.s3.amazonaws.com',
				region: 'us-east-1',
				accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
				secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
			},
			{ method: 'GET', key: 'test.txt', expiresIn: 86400, signingDate: new Date('2013-05-24T00:00:00Z') },
		);
		expect(new URL(url).searchParams.get('X-Amz-Signature')).toBe(
			'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
		);
	});

	it.each([
		'blog/a.png',
		"blog/a b(1)é+*'!~.png",
		'blog/%2e%2e/x&y=z?.glb',
		'avatars/😀.webp',
		'a//b',
	])('GET %s is the SDK address, byte for byte', async (key) => {
		const expected = await getSignedUrl(remoteSdk, new GetObjectCommand({ Bucket: BUCKET, Key: key }), {
			expiresIn: 300,
			signingDate,
		});
		const query = queryAddedBySdk(expected);
		expect(presignObjectUrl(remote, { method: 'GET', key, expiresIn: 300, signingDate, query })).toBe(expected);
	});

	it('PUT with a signed type and length is the SDK address, byte for byte', async () => {
		const command = new PutObjectCommand({
			Bucket: BUCKET,
			Key: 'blog/a.png',
			ContentType: 'image/png',
			ContentLength: 9,
		});
		const expected = await getSignedUrl(remoteSdk, command, {
			expiresIn: 300,
			signingDate,
			signableHeaders: new Set(['content-type', 'content-length']),
		});
		expect(
			presignObjectUrl(remote, {
				method: 'PUT',
				key: 'blog/a.png',
				expiresIn: 300,
				signingDate,
				signedHeaders: { 'content-type': 'image/png', 'content-length': '9' },
				query: queryAddedBySdk(expected),
			}),
		).toBe(expected);
	});

	it('refuses a key that URL parsing would move out of its prefix', () => {
		expect(() => presignObjectUrl(remote, { method: 'GET', key: 'blog/../avatars/x', expiresIn: 60 })).toThrow(
			TypeError,
		);
	});
});

function signatureHolds({ method, url, headers, body }: Exchange): boolean {
	const [, scope, names, signature] =
		/Credential=[^/]+\/(\S+), SignedHeaders=(\S+), Signature=(\w+)$/.exec(headers.authorization ?? '') ?? [];
	if (headers['x-amz-content-sha256'] !== createHash('sha256').update(body).digest('hex')) return false;
	const [path, search = ''] = url.split('?');
	const query = search.split('&').map((pair) => (pair && !pair.includes('=') ? `${pair}=` : pair));
	const canonical = [
		method,
		path,
		query.sort().join('&'),
		...names.split(';').map((name) => `${name}:${headers[name]}`),
		'',
		names,
		headers['x-amz-content-sha256'],
	].join('\n');
	const hash = createHash('sha256').update(canonical).digest('hex');
	const key = scope
		.split('/')
		.reduce<string | Buffer>((secret, part) => createHmac('sha256', secret).update(part).digest(), 'AWS4secret');
	const expected = createHmac('sha256', key)
		.update(['AWS4-HMAC-SHA256', headers['x-amz-date'], scope, hash].join('\n'))
		.digest('hex');
	return expected === signature;
}

async function outcomeOf(run: () => Promise<unknown>) {
	received = [];
	const outcome = await run().then(
		(value) => ({ value }),
		(error) => {
			const { kind, code } = classifyS3Error(error);
			return { kind, code };
		},
	);
	return {
		outcome,
		requests: received.map(({ method, url, headers, body }) => ({
			method,
			address: url.replace(/[?&]x-id=\w+/, ''),
			body: body.toString(),
			type: headers['content-type'],
			range: headers.range,
			cache: headers['cache-control'],
			encoding: headers['content-encoding'],
			metadata: headers['x-amz-meta-author'],
		})),
		signed: received.map(signatureHolds),
	};
}

const HEAD_FIELDS = [
	'ETag',
	'ContentLength',
	'ContentType',
	'ContentRange',
	'CacheControl',
	'ContentEncoding',
	'LastModified',
	'Metadata',
] as const;
const headFields = (head: Partial<Record<(typeof HEAD_FIELDS)[number], unknown>>) =>
	Object.fromEntries(HEAD_FIELDS.map((name) => [name, head[name]]));

const KEY = 'blog/a b(1)é.png';
const STORED_HEADERS = {
	etag: '"abc"',
	'content-type': 'image/png',
	'content-length': '3',
	'cache-control': 'max-age=60',
	'last-modified': 'Tue, 01 Dec 2026 00:00:00 GMT',
	'x-amz-meta-author': 'ada',
};
const listing = (contents: string, more: string) =>
	`<?xml version="1.0" encoding="UTF-8"?>\n<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${BUCKET}</Name>${contents}${more}</ListBucketResult>`;
const refusal = (status: number, code: string): Answer => ({
	status,
	body: `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${code} &amp; more</Message></Error>`,
});

type Operation = [name: string, sdkRun: () => Promise<unknown>, nativeRun: () => Promise<unknown>];

const put: Operation = [
	'put',
	() =>
		sdk
			.send(
				new PutObjectCommand({
					Bucket: BUCKET,
					Key: KEY,
					Body: Buffer.from('png'),
					ContentType: 'image/png',
					CacheControl: 'max-age=60',
					ContentEncoding: 'identity',
					Metadata: { author: 'ada' },
				}),
			)
			.then(({ ETag }) => ({ ETag })),
	() =>
		native.put(KEY, Buffer.from('png'), {
			contentType: 'image/png',
			cacheControl: 'max-age=60',
			contentEncoding: 'identity',
			metadata: { author: 'ada' },
		}),
];
const get: Operation = [
	'get',
	async () => {
		const found = await sdk.send(new GetObjectCommand({ Bucket: BUCKET, Key: KEY, Range: 'bytes=0-2' }));
		return { ...headFields(found), text: await found.Body?.transformToString() };
	},
	async () => {
		const found = await native.get(KEY, 'bytes=0-2');
		return { ...headFields(found), text: new TextDecoder().decode(found.bytes) };
	},
];
const head: Operation = [
	'head',
	() => sdk.send(new HeadObjectCommand({ Bucket: BUCKET, Key: KEY })).then(headFields),
	() => native.head(KEY).then(headFields),
];
const headBucket: Operation = [
	'headBucket',
	() => sdk.send(new HeadBucketCommand({ Bucket: BUCKET })).then(() => undefined),
	() => native.headBucket(),
];
const remove: Operation = [
	'delete',
	() => sdk.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: KEY })).then(() => undefined),
	() => native.delete(KEY),
];
const list: Operation = [
	'list',
	async () => {
		const page = await sdk.send(
			new ListObjectsV2Command({ Bucket: BUCKET, Prefix: 'blog/', ContinuationToken: 'a+/=', MaxKeys: 5 }),
		);
		return {
			Contents: (page.Contents ?? []).map(({ StorageClass: _unused, ...object }) => object),
			KeyCount: page.KeyCount,
			IsTruncated: page.IsTruncated,
			NextContinuationToken: page.NextContinuationToken,
		};
	},
	() => native.list({ prefix: 'blog/', continuationToken: 'a+/=', maxKeys: 5 }),
];

async function expectSame([, sdkRun, nativeRun]: Operation) {
	const expected = await outcomeOf(sdkRun);
	const actual = await outcomeOf(nativeRun);
	expect(actual).toEqual(expected);
	expect(actual.signed.length).toBeGreaterThan(0);
	expect(actual.signed.every(Boolean)).toBe(true);
	return actual;
}

describe('requests answered like the SDK', () => {
	it.each([
		put,
		get,
		head,
		headBucket,
		remove,
	])('%s succeeds with the same request and result', async (...operation) => {
		answer = ({ method }) => ({
			status: method === 'DELETE' ? 204 : method === 'GET' ? 206 : 200,
			headers: method === 'DELETE' ? {} : { ...STORED_HEADERS, ...(method === 'PUT' && { 'content-length': '0' }) },
			body: method === 'GET' ? 'png' : undefined,
		});
		const { outcome } = await expectSame(operation);
		expect(outcome).toHaveProperty('value');
	});

	const item = (key: string, size: number) =>
		`<Contents><Key>${key}</Key><LastModified>2026-12-01T00:00:00.000Z</LastModified><ETag>&quot;x&quot;</ETag><Size>${size}</Size><StorageClass>STANDARD</StorageClass></Contents>`;
	it.each([
		['an empty page', listing('', '<KeyCount>0</KeyCount><IsTruncated>false</IsTruncated>')],
		[
			'a page that continues',
			listing(
				`${item('blog/a &amp; b&#x2F;&#233;.png', 5)}${item('blog/&lt;IsTruncated&gt;.png', 0)}`,
				'<KeyCount>2</KeyCount><IsTruncated>true</IsTruncated><NextContinuationToken>t+/=</NextContinuationToken>',
			),
		],
	])('lists %s', async (_name, body) => {
		answer = () => ({ body });
		await expectSame(list);
	});

	it('deletes many keys with an integrity header and the same key set', async () => {
		answer = () => ({ body: '<DeleteResult/>' });
		const keys = ['a&b', 'c<d>', 'é'];
		await outcomeOf(() =>
			sdk.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: keys.map((Key) => ({ Key })) } })),
		);
		const [bySdk] = received;
		await outcomeOf(() => native.deleteMany(keys));
		const [byNative] = received;
		const decoded = ({ body }: Exchange) =>
			[...body.toString().matchAll(/<Key>(.*?)<\/Key>/g)].map(([, key]) =>
				key
					.replace(/&#(\d+);/g, (_all, point) => String.fromCodePoint(Number(point)))
					.replace(/&lt;/g, '<')
					.replace(/&gt;/g, '>')
					.replace(/&amp;/g, '&'),
			);
		expect([byNative.method, decoded(byNative)]).toEqual([bySdk.method, decoded(bySdk)]);
		expect(byNative.url).toMatch(/\?delete=?$/);
		expect(byNative.headers['content-md5']).toBe(createHash('md5').update(byNative.body).digest('base64'));
		expect(signatureHolds(byNative)).toBe(true);
	});
});

describe('refusals and failures', () => {
	it.each([
		['a missing object', 404, 'NoSuchKey'],
		['a missing bucket', 404, 'NoSuchBucket'],
		['a denied key', 403, 'AccessDenied'],
		['a wrong signature', 403, 'SignatureDoesNotMatch'],
	])('classifies %s alike, without a retry', async (_name, status, code) => {
		answer = () => refusal(status, code);
		const { requests } = await expectSame(get);
		expect(requests).toHaveLength(1);
	});

	it.each([404, 403])('classifies an empty %i on HEAD alike', async (status) => {
		answer = () => ({ status });
		await expectSame(head);
	});

	it('stops after three attempts under overload', async () => {
		answer = () => refusal(503, 'SlowDown');
		const { requests, outcome } = await expectSame(remove);
		expect(requests).toHaveLength(3);
		expect(outcome).toMatchObject({ kind: 'unavailable' });
	});

	it('recovers on the second attempt and signs it anew', async () => {
		answer = (_exchange, count) => (count === 1 ? refusal(503, 'SlowDown') : {});
		expect((await expectSame(remove)).requests).toHaveLength(2);
	});

	it('recovers after a dropped connection', async () => {
		answer = (_exchange, count) => (count === 1 ? 'hang-up' : {});
		expect((await expectSame(remove)).requests).toHaveLength(2);
	});

	it('gives up on a silent store, where the SDK as configured waits without a limit', async () => {
		answer = () => 'silence';
		const { port } = server.address() as AddressInfo;
		const impatient = objectStoreClient(
			{ bucketUrl: `http://127.0.0.1:${port}/${BUCKET}`, region: 'auto', ...credentials },
			50,
		);
		const { outcome } = await outcomeOf(() => impatient.delete(KEY));
		expect(outcome).toMatchObject({ kind: 'timeout' });
	});
});

describe('known differences', () => {
	it('decodes a stored gzip encoding, which the SDK hands over as stored', async () => {
		const stored = gzipSync('text');
		answer = () => ({ headers: { 'content-encoding': 'gzip' }, body: stored });
		const bySdk = await sdk.send(new GetObjectCommand({ Bucket: BUCKET, Key: KEY }));
		expect(Buffer.from((await bySdk.Body?.transformToByteArray()) ?? [])).toEqual(stored);
		expect(new TextDecoder().decode((await native.get(KEY)).bytes)).toBe('text');
	});

	it('signs an upload address without the checksum of an empty body the SDK adds to it', async () => {
		const bySdk = await getSignedUrl(sdk, new PutObjectCommand({ Bucket: BUCKET, Key: KEY }), { expiresIn: 60 });
		expect(new URL(bySdk).searchParams.get('x-amz-checksum-crc32')).toBe('AAAAAA==');
	});
});
