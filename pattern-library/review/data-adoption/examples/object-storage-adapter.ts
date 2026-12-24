import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	paginateListObjectsV2,
	S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type StoreErrorKind = 'not_found' | 'credentials' | 'limit' | 'unavailable' | 'unknown';

export class StoreError extends Error {
	constructor(
		readonly kind: StoreErrorKind,
		readonly code?: string,
	) {
		super(`Object store: ${kind}${code ? ` (${code})` : ''}`);
		this.name = 'StoreError';
	}
}

export interface StoreSettings {
	endpoint: string;
	bucket: string;
	accessKeyId: string;
	secretAccessKey: string;
}

const MAX_BYTES = 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ADDRESS_SECONDS = 300;

function storeError(error: unknown): StoreError {
	if (error instanceof StoreError) return error;
	const {
		name = '',
		$metadata,
		$response,
	} = error as {
		name?: string;
		$metadata?: { httpStatusCode?: number };
		$response?: unknown;
	};
	const status = $metadata?.httpStatusCode;
	if (name === 'NoSuchBucket' || status === 401 || status === 403) return new StoreError('credentials', name);
	if (status === 404) return new StoreError('not_found', name);
	if (status === 429 || (status !== undefined && status >= 500)) return new StoreError('unavailable', name);
	if (status === undefined && $response === undefined) return new StoreError('unavailable', name);
	return new StoreError('unknown', name);
}

export function openStore({ endpoint, bucket, accessKeyId, secretAccessKey }: StoreSettings) {
	const client =
		endpoint && bucket && accessKeyId && secretAccessKey
			? new S3Client({
					region: 'auto',
					endpoint,
					forcePathStyle: true,
					credentials: { accessKeyId, secretAccessKey },
					requestChecksumCalculation: 'WHEN_REQUIRED',
					maxAttempts: 2,
				})
			: null;

	const bucketKey = (key: string) => {
		if (key.split('/').some((segment) => segment === '' || segment === '.' || segment === '..'))
			throw new StoreError('unknown');
		return { Bucket: bucket, Key: key };
	};

	async function withClient<Answer>(use: (s3: S3Client, deadline: { abortSignal: AbortSignal }) => Promise<Answer>) {
		if (!client) throw new StoreError('credentials');
		try {
			return await use(client, { abortSignal: AbortSignal.timeout(8000) });
		} catch (error) {
			throw storeError(error);
		}
	}

	return {
		uploadUrl: ({ key, contentType, size }: { key: string; contentType: string; size: number }) =>
			withClient(async (s3) => {
				if (!IMAGE_TYPES.has(contentType) || !Number.isInteger(size) || size < 1 || size > MAX_BYTES)
					throw new StoreError('limit');
				const upload = new PutObjectCommand({ ...bucketKey(key), ContentType: contentType, ContentLength: size });
				const url = await getSignedUrl(s3, upload, {
					expiresIn: ADDRESS_SECONDS,
					signableHeaders: new Set(['host', 'content-type', 'content-length']),
				});
				return { url, headers: { 'content-type': contentType } };
			}),
		downloadUrl: (key: string) =>
			withClient((s3) => getSignedUrl(s3, new GetObjectCommand(bucketKey(key)), { expiresIn: ADDRESS_SECONDS })),
		head: (key: string) =>
			withClient(async (s3, deadline) => {
				const { ContentLength, ContentType } = await s3.send(new HeadObjectCommand(bucketKey(key)), deadline);
				return { key, size: ContentLength ?? 0, contentType: ContentType ?? '' };
			}),
		list: (prefix: string) =>
			withClient(async (client, deadline) => {
				const keys: string[] = [];
				for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket, Prefix: prefix }, deadline))
					for (const { Key } of page.Contents ?? []) if (Key) keys.push(Key);
				return keys;
			}),
		remove: (key: string) =>
			withClient(async (s3, deadline) => {
				await s3.send(new DeleteObjectCommand(bucketKey(key)), deadline);
			}),
	};
}
