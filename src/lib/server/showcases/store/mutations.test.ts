/**
 * The anonymous upload showcase hands out a presigned PUT. The size limit binds only if the
 * length is part of the signature: a URL signed for a declared size must not accept another.
 * A real S3 client signs here (fake credentials, nothing is sent).
 */
import { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';

const s3 = new S3Client({
	region: 'auto',
	endpoint: 'https://account.r2.cloudflarestorage.com',
	credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' },
});

vi.mock('#lib/server/store/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/store/index.ts')>()),
	s3,
	BUCKET: 'test-bucket',
	checkObjectLimit: async () => null,
}));

const { generateUploadUrl } = await import('./mutations');

describe('generateUploadUrl', () => {
	it('signs the declared length and type into the URL', async () => {
		const { url } = await generateUploadUrl('a.png', 'image/png', 1234);
		const signed = new URL(url).searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? [];
		expect(signed).toEqual(expect.arrayContaining(['content-length', 'content-type', 'host']));
	});

	it('refuses a missing or oversized length before signing', async () => {
		await expect(generateUploadUrl('a.png', 'image/png', 0)).rejects.toThrow();
		await expect(generateUploadUrl('a.png', 'image/png', Number.NaN)).rejects.toThrow();
		await expect(generateUploadUrl('a.png', 'image/png', 3 * 1024 * 1024)).rejects.toThrow();
	});
});
