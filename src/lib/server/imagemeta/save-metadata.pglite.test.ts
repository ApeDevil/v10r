import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldProvenance, ImageAnalysis } from '#lib/schemas/image-metadata.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { imageAsset, imageMetadata, imageMetadataTag } from '#lib/server/db/schema/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/store/image.ts', () => ({}));

const { recordProposal, saveImageMetadata } = await import('./handlers');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'owner-image' });
const STRANGER = makeUser({ id: 'stranger-image' });
const ALL_HUMAN: FieldProvenance = {
	title: 'human',
	caption: 'human',
	altText: 'human',
	keywords: 'human',
	category: 'human',
};
const PROPOSED: ImageAnalysis = {
	title: 'A red bicycle ',
	caption: 'A bicycle by a wall.',
	altText: 'Red bicycle',
	keywords: ['Bicycle', 'red'],
	category: 'photo',
	confidence: { title: 'high', caption: 'high', altText: 'high', keywords: 'high', category: 'high' },
};
const FORM = {
	imageId: 'img',
	title: 'A red bicycle',
	caption: '',
	altText: 'My own words',
	keywords: ['red', 'bicycle'],
	category: 'photo' as const,
	includeLocation: false,
	gpsLat: 52.5,
	gpsLng: 13.4,
};

const propose = () =>
	recordProposal('img', {
		ok: true,
		analysis: PROPOSED,
		providerId: 'fake',
		modelId: 'fake',
		inputTokens: 1,
		outputTokens: 1,
		reasoningTokens: null,
		durationMs: 1,
		cost: null,
	});
const stored = async () => (await db.select().from(imageMetadata).where(eq(imageMetadata.imageId, 'img')))[0];

describe('saveImageMetadata', () => {
	beforeAll(async () => {
		await db.insert(user).values([OWNER, STRANGER]);
	});
	beforeEach(async () => {
		await db.delete(imageAsset);
		await db.insert(imageAsset).values({
			id: 'img',
			userId: OWNER.id,
			storageKey: 'key',
			mimeType: 'image/webp',
			fileSize: 1,
			width: 1,
			height: 1,
		});
	});
	afterAll(async () => {
		await testClient?.close();
	});

	it('records unedited model text as an AI draft even when the form claims a human wrote it', async () => {
		await propose();
		await saveImageMetadata(OWNER.id, FORM, ALL_HUMAN);
		expect((await stored())?.fieldProvenance).toEqual({
			title: 'ai-draft',
			caption: 'empty',
			altText: 'human',
			keywords: 'ai-draft',
			category: 'human',
		});
	});

	it('keeps the claim when no proposal was made', async () => {
		await saveImageMetadata(OWNER.id, FORM, ALL_HUMAN);
		expect((await stored())?.fieldProvenance).toMatchObject({ title: 'human', keywords: 'human' });
	});

	it('stores no coordinates without the opt-in, and one tag set across repeated saves', async () => {
		await saveImageMetadata(OWNER.id, FORM, ALL_HUMAN);
		await saveImageMetadata(OWNER.id, { ...FORM, keywords: ['Red', 'red', 'wall'] }, ALL_HUMAN);
		expect(await stored()).toMatchObject({ gpsLat: null, gpsLng: null, approvedBy: OWNER.id });
		expect(await db.select().from(imageMetadataTag)).toHaveLength(2);
	});

	it('refuses to write to another user’s image', async () => {
		await expect(saveImageMetadata(STRANGER.id, FORM, ALL_HUMAN)).rejects.toMatchObject({ kind: 'not_found' });
		expect(await stored()).toBeUndefined();
	});
});
