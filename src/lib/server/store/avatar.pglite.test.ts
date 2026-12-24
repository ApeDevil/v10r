import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;
const bucket = vi.hoisted(() => new Set<string>());

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('./index', () => ({
	BUCKET: 'test-bucket',
	s3: {
		send: async (command: { constructor: { name: string }; input: { Key: string } }) => {
			if (command.constructor.name === 'PutObjectCommand') bucket.add(command.input.Key);
			else bucket.delete(command.input.Key);
		},
	},
}));

const { db } = await import('#lib/server/db/index.ts');
const { removeAvatar, uploadAvatar } = await import('./avatar');

const picture = (type: string) => new File(['x'], '../evil.html', { type });

beforeAll(async () => {
	await db.insert(user).values([makeUser({ id: 'usr_1' }), makeUser({ id: 'victim_2' })]);
});

afterAll(async () => {
	await testClient?.close();
});

it('keeps one avatar object per user, whatever type replaces it, and none after removal', async () => {
	await uploadAvatar('usr_1', picture('image/png'));
	const current = await uploadAvatar('usr_1', picture('image/jpeg'));
	expect(current).toBe('/avatars/usr_1.jpg');
	expect([...bucket]).toEqual(['avatars/usr_1.jpg']);
	await uploadAvatar('usr_1', picture('image/jpeg'));
	expect([...bucket]).toEqual(['avatars/usr_1.jpg']);
	await removeAvatar('usr_1', current);
	expect(bucket.size).toBe(0);
});

it('never deletes a picture that the image column names but another user uploaded', async () => {
	const theirs = await uploadAvatar('victim_2', picture('image/png'));
	const claim = () => db.update(user).set({ image: theirs }).where(eq(user.id, 'usr_1'));
	await claim();
	await uploadAvatar('usr_1', picture('image/jpeg'));
	expect([...bucket].sort()).toEqual(['avatars/usr_1.jpg', 'avatars/victim_2.png']);
	await claim();
	await removeAvatar('usr_1', theirs);
	expect(bucket.has('avatars/victim_2.png')).toBe(true);
	bucket.clear();
});

it('refuses a type outside the list before anything is stored', async () => {
	await expect(uploadAvatar('usr_1', picture('image/svg+xml'))).rejects.toThrow('Unsupported');
	expect(bucket.size).toBe(0);
});
