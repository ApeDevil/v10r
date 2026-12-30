import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeMember, tribePost, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { averageStars, CRITIQUES_PER_PAGE } from '#lib/tribe/rating.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { eraseTribeParticipation } = await import('#lib/server/tribe/erase-participation.ts');
const { listCritiques, rateSeed, withdrawRating } = await import('./index.ts');

const seed = { type: 'pattern', id: 'comments' };
const ADA = 'ada-rates';
const BEN = 'ben-rates';

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	for (const table of [tribeRating, tribePost, tribeMember, tribe, user]) await db.delete(table);
	await db.insert(user).values([makeUser({ id: ADA, name: 'Ada' }), makeUser({ id: BEN, name: 'Ben' })]);
});

async function totals() {
	const [row] = await db.select().from(tribe);
	return row && { ratingCount: row.ratingCount, ratingTotal: row.ratingTotal, memberCount: row.memberCount };
}

const moderate = (status: 'hidden' | 'removed', critique: string | null) =>
	db.update(tribeRating).set({ critiqueStatus: status, critique }).where(eq(tribeRating.userId, ADA));

describe('one rating per person and seed', () => {
	it('opens the tribe, joins the person and counts the stars', async () => {
		await rateSeed({ seed, userId: ADA, stars: 5, critique: 'Clear' });
		await rateSeed({ seed, userId: BEN, stars: 2 });
		const stored = await totals();
		expect(stored).toEqual({ ratingCount: 2, ratingTotal: 7, memberCount: 2 });
		expect(averageStars(stored)).toBe(3.5);
	});

	it('changes the one rating instead of adding a second', async () => {
		await rateSeed({ seed, userId: ADA, stars: 5, critique: 'Clear' });
		await rateSeed({ seed, userId: ADA, stars: 1 });
		expect(await totals()).toEqual({ ratingCount: 1, ratingTotal: 1, memberCount: 1 });
		expect(await db.select().from(tribeRating)).toMatchObject([{ stars: 1, critique: null }]);
	});

	it('writes nothing when the same rating is sent again', async () => {
		await rateSeed({ seed, userId: ADA, stars: 4, critique: 'Same' });
		const before = await db.select().from(tribeRating);
		await rateSeed({ seed, userId: ADA, stars: 4, critique: 'Same' });
		expect(await db.select().from(tribeRating)).toEqual(before);
		expect(await totals()).toMatchObject({ ratingCount: 1, ratingTotal: 4 });
	});

	it('withdraws once, and the average of nothing is no number', async () => {
		await rateSeed({ seed, userId: ADA, stars: 5 });
		await withdrawRating({ seed, userId: ADA });
		await withdrawRating({ seed, userId: ADA });
		const stored = await totals();
		expect(stored).toEqual({ ratingCount: 0, ratingTotal: 0, memberCount: 1 });
		expect(averageStars(stored)).toBeNull();
	});

	it('opens no tribe for a withdrawal of nothing', async () => {
		await withdrawRating({ seed, userId: ADA });
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('marks activity for a new critique, not for stars alone', async () => {
		await rateSeed({ seed, userId: ADA, stars: 5 });
		const longAgo = new Date('2020-01-01T00:00:00Z');
		await db.update(tribe).set({ lastActivityAt: longAgo });
		await rateSeed({ seed, userId: ADA, stars: 3 });
		expect((await db.select().from(tribe))[0].lastActivityAt).toEqual(longAgo);
		await rateSeed({ seed, userId: ADA, stars: 3, critique: 'Now with words' });
		expect((await db.select().from(tribe))[0].lastActivityAt.getTime()).toBeGreaterThan(longAgo.getTime());
	});

	it('leaves the right totals when an account is erased', async () => {
		await rateSeed({ seed, userId: ADA, stars: 5, critique: 'Going' });
		await rateSeed({ seed, userId: BEN, stars: 2 });
		await db.transaction((tx) => eraseTribeParticipation(tx, ADA));
		expect(await totals()).toEqual({ ratingCount: 1, ratingTotal: 2, memberCount: 1 });
		await rateSeed({ seed, userId: BEN, stars: 3 });
		expect(await totals()).toMatchObject({ ratingCount: 1, ratingTotal: 3 });
	});
});

describe('a moderated critique', () => {
	it.each([
		['hidden', 'Rude words'],
		['removed', null],
	] as const)('keeps its %s state while the stars still change', async (status, kept) => {
		await rateSeed({ seed, userId: ADA, stars: 1, critique: 'Rude words' });
		await moderate(status, kept);

		await expect(rateSeed({ seed, userId: ADA, stars: 5, critique: 'Other words' })).rejects.toMatchObject({
			kind: 'critique_moderated',
		});
		expect(await totals()).toMatchObject({ ratingTotal: 1 });

		await rateSeed({ seed, userId: ADA, stars: 2 });
		expect(await db.select().from(tribeRating)).toMatchObject([{ stars: 2, critique: kept, critiqueStatus: status }]);
		expect(await totals()).toMatchObject({ ratingCount: 1, ratingTotal: 2 });
	});

	it('is shown to its author alone', async () => {
		await rateSeed({ seed, userId: ADA, stars: 1, critique: 'Rude words' });
		await moderate('hidden', 'Rude words');
		expect((await listCritiques({ seed })).critiques).toEqual([]);
		expect((await listCritiques({ seed, viewerId: BEN })).critiques).toEqual([]);
		expect((await listCritiques({ seed, viewerId: ADA })).critiques).toMatchObject([
			{ isOwn: true, status: 'hidden', critique: 'Rude words' },
		]);
		await moderate('removed', null);
		expect((await listCritiques({ seed, viewerId: ADA })).critiques).toMatchObject([
			{ isOwn: true, status: 'removed', critique: null },
		]);
	});
});

describe('the critiques of a seed', () => {
	async function manyCritiques(count: number) {
		const people = Array.from({ length: count }, (_, index) => `${String(index).padStart(8, '0')}-person`);
		await db.insert(user).values(people.map((id) => makeUser({ id })));
		await rateSeed({ seed, userId: ADA, stars: 3, critique: 'From Ada' });
		const [{ id: tribeId }] = await db.select().from(tribe);
		const updatedAt = new Date('2026-12-29T12:00:00.123Z');
		await db.insert(tribeRating).values(
			people.map((userId, index) => ({
				id: `trt_${String(index).padStart(4, '0')}`,
				tribeId,
				userId,
				stars: 4,
				critique: `Critique ${index}`,
				updatedAt,
			})),
		);
	}

	it('come in bounded pages that skip and repeat nothing, with the own one first', async () => {
		const others = CRITIQUES_PER_PAGE * 2 + 3;
		await manyCritiques(others);
		const seen: string[] = [];
		const sizes: number[] = [];
		let cursor: string | undefined;
		do {
			const page = await listCritiques({ seed, cursor, viewerId: ADA });
			seen.push(...page.critiques.map(({ critique }) => critique ?? ''));
			sizes.push(page.critiques.length);
			cursor = page.nextCursor ?? undefined;
		} while (cursor);
		expect(seen[0]).toBe('From Ada');
		expect(new Set(seen).size).toBe(others + 1);
		expect(seen).toHaveLength(others + 1);
		expect(sizes).toEqual([CRITIQUES_PER_PAGE + 1, CRITIQUES_PER_PAGE, 3]);
	});

	it('leave out stars without words, other seeds, and give no account id away', async () => {
		await rateSeed({ seed, userId: ADA, stars: 3, critique: 'From Ada' });
		await rateSeed({ seed, userId: BEN, stars: 5 });
		await rateSeed({ seed: { ...seed, id: 'drafts' }, userId: BEN, stars: 5, critique: 'Elsewhere' });
		const page = await listCritiques({ seed });
		expect(page).toMatchObject({ critiques: [{ authorName: 'Ada', isOwn: false, stars: 3 }], nextCursor: null });
		expect(JSON.stringify(page)).not.toContain(ADA);
	});

	it.each([
		'bm90LWpzb24',
		Buffer.from('["2026-99-99T00:00:00.000Z","trt_1"]').toString('base64url'),
		Buffer.from('[null]').toString('base64url'),
	])('start at the first page for a cursor nobody was given: %s', async (cursor) => {
		await rateSeed({ seed, userId: ADA, stars: 3, critique: 'From Ada' });
		expect((await listCritiques({ seed, cursor })).critiques).toHaveLength(1);
	});
});
