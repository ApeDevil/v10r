import { createHash, createHmac } from 'node:crypto';

export interface ObjectStoreAccount {
	bucketUrl: string;
	region: string;
	accessKeyId: string;
	secretAccessKey: string;
}

export interface PresignOptions {
	method: 'GET' | 'PUT';
	key: string;
	expiresIn: number;
	signingDate?: Date;
	signedHeaders?: Readonly<Record<string, string>>;
	query?: Readonly<Record<string, string>>;
}

export interface StoredObjectHead {
	ETag?: string;
	ContentLength?: number;
	ContentType?: string;
	ContentRange?: string;
	CacheControl?: string;
	ContentEncoding?: string;
	LastModified?: Date;
	Metadata: Record<string, string>;
}

export interface StoredObjectPage {
	Contents: { Key: string; Size: number; LastModified: Date; ETag: string }[];
	KeyCount: number;
	IsTruncated: boolean;
	NextContinuationToken?: string;
}

export interface PutObjectOptions {
	contentType?: string;
	cacheControl?: string;
	contentEncoding?: string;
	metadata?: Readonly<Record<string, string>>;
}

export class ObjectStoreRefusal extends Error {
	constructor(
		name: string,
		message: string,
		readonly Code: string | undefined,
		readonly $metadata: { httpStatusCode: number; attempts: number },
	) {
		super(message);
		this.name = name;
	}
}

const MAX_ATTEMPTS = 3;
const FIRST_RETRY_MS = 100;
const RETRIED_STATUS = new Set([500, 502, 503, 504]);
const RETRIED_CODES = new Set([
	'SlowDown',
	'RequestTimeout',
	'Throttling',
	'ThrottlingException',
	'TooManyRequestsException',
]);

const sha256Hex = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();
const encode = (text: string) =>
	encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const byCodeUnit = ([a]: readonly [string, string], [b]: readonly [string, string]) => (a < b ? -1 : a > b ? 1 : 0);
const canonicalQuery = (query: Readonly<Record<string, string>>) =>
	Object.entries(query)
		.map(([name, value]) => [encode(name), encode(value)] as const)
		.sort(byCodeUnit)
		.map(([name, value]) => `${name}=${value}`)
		.join('&');
const amzDate = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

interface SignableRequest {
	method: string;
	path: string;
	query: Readonly<Record<string, string>>;
	headers: Readonly<Record<string, string>>;
	payloadHash: string;
	date: Date;
}

function credentialScope(account: ObjectStoreAccount, date: Date): string {
	return `${amzDate(date).slice(0, 8)}/${account.region}/s3/aws4_request`;
}

function signatureOf(account: ObjectStoreAccount, request: SignableRequest): string {
	const headers = Object.entries(request.headers).sort(byCodeUnit);
	const canonicalRequest = [
		request.method,
		request.path,
		canonicalQuery(request.query),
		...headers.map(([name, value]) => `${name}:${value.trim().replace(/\s+/g, ' ')}`),
		'',
		headers.map(([name]) => name).join(';'),
		request.payloadHash,
	].join('\n');
	const scope = credentialScope(account, request.date);
	const toSign = ['AWS4-HMAC-SHA256', amzDate(request.date), scope, sha256Hex(canonicalRequest)].join('\n');
	const signingKey = scope.split('/').reduce<string | Buffer>(hmac, `AWS4${account.secretAccessKey}`);
	return createHmac('sha256', signingKey).update(toSign).digest('hex');
}

function objectPath(account: ObjectStoreAccount, key: string): string {
	const { pathname } = new URL(account.bucketUrl);
	const path = `${pathname.replace(/\/$/, '')}/${key.split('/').map(encode).join('/')}`;
	if (/\/\.\.?(\/|$)/.test(path)) throw new TypeError(`An object key may not hold a dot segment: ${key}`);
	return path;
}

export function presignObjectUrl(account: ObjectStoreAccount, options: PresignOptions): string {
	const date = options.signingDate ?? new Date();
	const headers: Record<string, string> = { ...options.signedHeaders, host: new URL(account.bucketUrl).host };
	const path = objectPath(account, options.key);
	const query: Record<string, string> = {
		...options.query,
		'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
		'X-Amz-Credential': `${account.accessKeyId}/${credentialScope(account, date)}`,
		'X-Amz-Date': amzDate(date),
		'X-Amz-Expires': String(options.expiresIn),
		'X-Amz-SignedHeaders': Object.keys(headers).sort().join(';'),
	};
	const signature = signatureOf(account, {
		method: options.method,
		path,
		query,
		headers,
		payloadHash: 'UNSIGNED-PAYLOAD',
		date,
	});
	return `${new URL(account.bucketUrl).origin}${path}?${canonicalQuery({ ...query, 'X-Amz-Signature': signature })}`;
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text: string): string {
	return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
		if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
		if (decimal) return String.fromCodePoint(Number(decimal));
		return XML_ENTITIES[name] ?? whole;
	});
}

const encodeXml = (text: string) => text.replace(/[&<>"'\r\n]/g, (char) => `&#${char.charCodeAt(0)};`);

function xmlElements(xml: string, name: string): string[] {
	return [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((match) => match[1]);
}

function xmlText(xml: string, name: string): string | undefined {
	const [inner] = xmlElements(xml, name);
	return inner === undefined ? undefined : decodeXml(inner);
}

interface StoreRequest {
	method: string;
	path: string;
	query?: Readonly<Record<string, string>>;
	headers?: Readonly<Record<string, string | undefined>>;
	body?: Uint8Array;
}

function headOf(response: Response): StoredObjectHead {
	const read = (name: string) => response.headers.get(name) ?? undefined;
	const length = read('content-length');
	const modified = read('last-modified');
	return {
		ETag: read('etag'),
		ContentLength: length === undefined ? undefined : Number(length),
		ContentType: read('content-type'),
		ContentRange: read('content-range'),
		CacheControl: read('cache-control'),
		ContentEncoding: read('content-encoding'),
		LastModified: modified === undefined ? undefined : new Date(modified),
		Metadata: Object.fromEntries(
			[...response.headers]
				.filter(([name]) => name.startsWith('x-amz-meta-'))
				.map(([name, value]) => [name.slice('x-amz-meta-'.length), value]),
		),
	};
}

async function refusalOf(response: Response, attempts: number): Promise<ObjectStoreRefusal> {
	const xml = await response.text();
	const code = xmlText(xml, 'Code');
	const name = code ?? (response.status === 404 ? 'NotFound' : 'Unknown');
	return new ObjectStoreRefusal(name, xmlText(xml, 'Message') ?? 'Unknown', code, {
		httpStatusCode: response.status,
		attempts,
	});
}

export function objectStoreClient(account: ObjectStoreAccount, timeoutMs = 30_000) {
	const { origin, host } = new URL(account.bucketUrl);
	const bucketPath = objectPath(account, '');

	const attempt = (request: StoreRequest): Promise<Response> => {
		const date = new Date();
		const payloadHash = sha256Hex(request.body ?? '');
		const headers: Record<string, string> = {
			host,
			'x-amz-content-sha256': payloadHash,
			'x-amz-date': amzDate(date),
		};
		for (const [name, value] of Object.entries(request.headers ?? {})) if (value !== undefined) headers[name] = value;
		const query = request.query ?? {};
		const signature = signatureOf(account, { ...request, query, headers, payloadHash, date });
		const { host: _host, ...sent } = headers;
		const search = canonicalQuery(query);
		return fetch(`${origin}${request.path}${search && `?${search}`}`, {
			method: request.method,
			headers: {
				...sent,
				'accept-encoding': 'identity',
				authorization: `AWS4-HMAC-SHA256 Credential=${account.accessKeyId}/${credentialScope(account, date)}, SignedHeaders=${Object.keys(headers).sort().join(';')}, Signature=${signature}`,
			},
			body: request.body as BodyInit | undefined,
			signal: AbortSignal.timeout(timeoutMs),
			redirect: 'error',
		});
	};

	const send = async (request: StoreRequest): Promise<Response> => {
		for (let attempts = 1; ; attempts++) {
			let failure: unknown;
			try {
				const response = await attempt(request);
				if (response.ok) return response;
				const refusal = await refusalOf(response, attempts);
				if (!RETRIED_STATUS.has(response.status) && !RETRIED_CODES.has(refusal.name)) throw refusal;
				failure = refusal;
			} catch (error) {
				if (error instanceof ObjectStoreRefusal || (error as Error).name === 'TimeoutError') throw error;
				failure = error;
			}
			if (attempts === MAX_ATTEMPTS) throw failure;
			await new Promise((done) => setTimeout(done, Math.random() * FIRST_RETRY_MS * 2 ** (attempts - 1)));
		}
	};

	return {
		async put(key: string, body: Uint8Array, options: PutObjectOptions = {}): Promise<{ ETag?: string }> {
			const metadata = Object.entries(options.metadata ?? {}).map(([n, v]) => [`x-amz-meta-${n.toLowerCase()}`, v]);
			const response = await send({
				method: 'PUT',
				path: objectPath(account, key),
				body,
				headers: {
					'content-type': options.contentType ?? 'application/octet-stream',
					'cache-control': options.cacheControl,
					'content-encoding': options.contentEncoding,
					...Object.fromEntries(metadata),
				},
			});
			await response.arrayBuffer();
			return { ETag: response.headers.get('etag') ?? undefined };
		},
		async get(key: string, range?: string): Promise<StoredObjectHead & { bytes: Uint8Array }> {
			const response = await send({ method: 'GET', path: objectPath(account, key), headers: { range } });
			return { ...headOf(response), bytes: new Uint8Array(await response.arrayBuffer()) };
		},
		async head(key: string): Promise<StoredObjectHead> {
			return headOf(await send({ method: 'HEAD', path: objectPath(account, key) }));
		},
		async headBucket(): Promise<void> {
			await send({ method: 'HEAD', path: bucketPath });
		},
		async delete(key: string): Promise<void> {
			await (await send({ method: 'DELETE', path: objectPath(account, key) })).arrayBuffer();
		},
		async deleteMany(keys: readonly string[]): Promise<void> {
			const objects = keys.map((key) => `<Object><Key>${encodeXml(key)}</Key></Object>`).join('');
			const body = Buffer.from(`<Delete xmlns="http://s3.amazonaws.com/doc/2006-03-01/">${objects}</Delete>`);
			const response = await send({
				method: 'POST',
				path: bucketPath,
				query: { delete: '' },
				body,
				headers: {
					'content-type': 'application/xml',
					'content-md5': createHash('md5').update(body).digest('base64'),
				},
			});
			await response.arrayBuffer();
		},
		async list(
			options: { prefix?: string; continuationToken?: string; maxKeys?: number } = {},
		): Promise<StoredObjectPage> {
			const query: Record<string, string> = { 'list-type': '2' };
			if (options.prefix !== undefined) query.prefix = options.prefix;
			if (options.continuationToken !== undefined) query['continuation-token'] = options.continuationToken;
			if (options.maxKeys !== undefined) query['max-keys'] = String(options.maxKeys);
			const xml = await (await send({ method: 'GET', path: bucketPath, query })).text();
			const envelope = xml.replace(/<Contents>[\s\S]*?<\/Contents>/g, '');
			return {
				Contents: xmlElements(xml, 'Contents').map((item) => ({
					Key: xmlText(item, 'Key') ?? '',
					Size: Number(xmlText(item, 'Size')),
					LastModified: new Date(xmlText(item, 'LastModified') ?? Number.NaN),
					ETag: xmlText(item, 'ETag') ?? '',
				})),
				KeyCount: Number(xmlText(envelope, 'KeyCount') ?? 0),
				IsTruncated: xmlText(envelope, 'IsTruncated') === 'true',
				NextContinuationToken: xmlText(envelope, 'NextContinuationToken'),
			};
		},
	};
}
