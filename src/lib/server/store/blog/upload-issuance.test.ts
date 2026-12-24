import { S3Client } from '@aws-sdk/client-s3';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listed = vi.hoisted(() => ({ count: 0 }));

/** Signing is offline: a real client with throwaway credentials, its network calls answered here. */
vi.mock('../index', () => {
	const s3 = new S3Client({
		region: 'auto',
		endpoint: 'https://account.r2.cloudflarestorage.com',
		credentials: { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' },
	});
	s3.send = (async () => ({ KeyCount: listed.count })) as unknown as typeof s3.send;
	return { BUCKET: 'test-bucket', s3 };
});

const { generateBlogUploadUrl, verifyUploadTicket } = await import('./mutations');

describe('generateBlogUploadUrl', () => {
	beforeEach(() => {
		listed.count = 0;
	});

	it('signs the type and the size, so the store refuses any other upload', async () => {
		const { url } = await generateBlogUploadUrl('usr_1', 'a.png', 'image/png', 1234);
		expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
	});

	it.each([
		['photo.php', 'image/png', 'png'],
		['x./../../avatars/usr_2', 'image/jpeg', 'jpg'],
		['no-extension', 'model/gltf-binary', 'glb'],
	])('names %s by its accepted type, never by its file name', async (fileName, mimeType, extension) => {
		const { key, ticket } = await generateBlogUploadUrl('usr_1', fileName, mimeType, 10);
		expect(key).toMatch(new RegExp(`^blog/[0-9a-f-]{36}\\.${extension}$`));
		expect(verifyUploadTicket(ticket, key, 'usr_1')).toMatchObject({ fileName, mimeType });
	});

	it.each([
		['text/html', 10, 'not allowed'],
		['image/png', 10 * 1024 * 1024 + 1, 'exceeds the 10 MB limit'],
	])('refuses %s of %i bytes', async (mimeType, size, message) => {
		await expect(generateBlogUploadUrl('usr_1', 'a', mimeType, size)).rejects.toThrow(message);
	});

	it('refuses when the namespace is full', async () => {
		listed.count = 100;
		await expect(generateBlogUploadUrl('usr_1', 'a.png', 'image/png', 10)).rejects.toThrow('limit reached');
	});
});
