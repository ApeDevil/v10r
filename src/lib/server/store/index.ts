import { S3Client } from '@aws-sdk/client-s3';
import { R2_ACCESS_KEY_ID, R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_SECRET_ACCESS_KEY } from '$app/env/private';
import { STORAGE_ATTEMPTS, STORAGE_WAIT_LIMITS } from './config';

export interface StorageAccount {
	endpoint: string;
	credentials: { accessKeyId: string; secretAccessKey: string };
}

export function createStorageClient(account: StorageAccount, limits = STORAGE_WAIT_LIMITS): S3Client {
	return new S3Client({
		region: 'auto',
		...account,
		maxAttempts: STORAGE_ATTEMPTS,
		// The SDK only logs a passed `requestTimeout` unless `throwOnRequestTimeout` is set.
		requestHandler: { ...limits, throwOnRequestTimeout: true },
	});
}

function createS3(): S3Client | null {
	const accountId = R2_ACCOUNT_ID;
	const accessKeyId = R2_ACCESS_KEY_ID;
	const secretAccessKey = R2_SECRET_ACCESS_KEY;
	if (!accountId || !accessKeyId || !secretAccessKey || !R2_BUCKET_NAME) return null;
	return createStorageClient({
		endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
		credentials: { accessKeyId, secretAccessKey },
	});
}

export const s3: S3Client | null = createS3();
export const BUCKET: string = R2_BUCKET_NAME ?? '';

// Public surface. This file is a construction site (it builds the S3 client), so the
// re-exports live here rather than in a separate barrel — callers outside `store/` must
// still be able to reach the error, type and guard modules without a deep import.
export { classifyS3Error, StoreError, type StoreErrorKind } from './errors';
export {
	assertShowcaseKey,
	checkObjectLimit,
	isPublicShowcaseKey,
	ownAvatarKey,
	SHOWCASE_PREFIX,
	SHOWCASE_PRIVATE_PREFIXES,
} from './guards';
export * from './types';
