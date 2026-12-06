import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { MAX_UPLOAD_SIZE, PRESIGNED_URL_EXPIRY } from '#lib/server/store/config.ts';
import type { PresignedUrlResult, UploadResult } from '#lib/server/store/index.ts';
import { assertShowcaseKey, BUCKET, checkObjectLimit, StoreError, s3 } from '#lib/server/store/index.ts';

function requireS3() {
	if (!s3) throw new StoreError('credentials', 'R2 storage is not configured');
	return s3;
}

const UPLOAD_PREFIX = 'showcase/uploads/';

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'application/pdf'];

/**
 * Generate a presigned PUT URL for direct browser upload.
 * Content-Type and Content-Length are locked into the signature — the client must send the same
 * type and exactly the size it declared.
 */
export async function generateUploadUrl(
	fileName: string,
	mimeType: string,
	fileSize: number,
): Promise<PresignedUrlResult & { key: string }> {
	const client = requireS3();

	if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
		throw new StoreError(
			'forbidden',
			`File type "${mimeType}" is not allowed. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
		);
	}

	if (!Number.isSafeInteger(fileSize) || fileSize <= 0) {
		throw new StoreError('limit', 'The file size is missing.');
	}

	if (fileSize > MAX_UPLOAD_SIZE) {
		throw new StoreError('limit', `File size ${(fileSize / 1024 / 1024).toFixed(1)} MB exceeds the 2 MB limit`);
	}

	const limitMsg = await checkObjectLimit();
	if (limitMsg) {
		throw new StoreError('limit', limitMsg);
	}

	// Generate key with UUID
	const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() : 'bin';
	const key = `${UPLOAD_PREFIX}${crypto.randomUUID()}.${ext}`;

	const command = new PutObjectCommand({
		Bucket: BUCKET,
		Key: key,
		ContentType: mimeType,
		// Signed too: the size limit above is a claim of the caller's until the storage refuses a
		// body of any other length. Without it an anonymous visitor could put any size into the
		// bucket with a URL issued for 2 MB (docs/foundation/cost-exposure-inventory.md).
		ContentLength: fileSize,
	});

	const url = await getSignedUrl(client, command, {
		expiresIn: PRESIGNED_URL_EXPIRY,
		signableHeaders: new Set(['content-type', 'content-length']),
	});

	return {
		url,
		key,
		expiresIn: PRESIGNED_URL_EXPIRY,
		expiresAt: new Date(Date.now() + PRESIGNED_URL_EXPIRY * 1000).toISOString(),
	};
}

/**
 * Confirm an upload by verifying the object exists via HeadObject.
 * Returns metadata about the uploaded object.
 */
export async function confirmUpload(key: string): Promise<UploadResult> {
	// Guard before requireS3(): an unconfigured bucket must not be what decides
	// whether the namespace check runs. See store/blog/queries.ts:15-16.
	assertShowcaseKey(key);
	const client = requireS3();

	const res = await client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));

	return {
		key,
		etag: res.ETag ?? '',
		size: res.ContentLength ?? 0,
		contentType: res.ContentType ?? 'unknown',
	};
}
