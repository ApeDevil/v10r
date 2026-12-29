import type { PGlite } from '@electric-sql/pglite';
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeMember, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;

vi.mock('$app/env', () => ({ dev: true, building: false, browser: false, version: 'test' }));
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/tribe/registered-seed-types.ts', async () => {
	const { createSeedTypes } = await import('#lib/server/tribe/seed-types.ts');
	const describeKnown = async (ids: readonly string[]) =>
		new Map(
			ids
				.filter((id) => id !== 'missing')
				.map((id) => [
					id,
					{ title: id, href: `/${id}`, authorId: null, authorAgeLevel: id === 'adult' ? (18 as const) : (0 as const) },
				]),
		);
	return {
		registeredSeedTypes: createSeedTypes([
			{ type: 'pattern', actions: ['rating'], describe: describeKnown },
			{ type: 'article', actions: ['discussion', 'age', 'reporting', 'follow'], describe: describeKnown },
		]),
	};
});

const { db } = await import('#lib/server/db/index.ts');
const { DELETE, PUT } = await import('./+server.ts');
const { GET } = await import('../critiques/+server.ts');

const seed = { type: 'pattern', id: 'comments' };
let person = 0;

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	for (const table of [tribeRating, tribeMember, tribe, user]) await db.delete(table);
	person += 1;
	await db.insert(user).values(makeUser({ id: raterId(), name: 'Ada' }));
});

const raterId = () => `rater-${person}`;

function event(method: string, body: unknown, signedIn = true): RequestEvent {
	const id = raterId();
	return {
		url: new URL('https://www.v10r.test/api/tribe/rating'),
		request: new Request('https://www.v10r.test/api/tribe/rating', {
			method,
			body: typeof body === 'string' ? body : JSON.stringify(body),
		}),
		locals: {
			user: signedIn ? { id } : null,
			session: signedIn ? { id: `ses_${id}` } : null,
			locale: 'en',
			clientIp: `203.0.113.${person}`,
		},
	} as unknown as RequestEvent;
}

const put = (body: unknown, signedIn?: boolean) => PUT(event('PUT', body, signedIn) as never) as Promise<Response>;
const withdraw = (body: unknown) => DELETE(event('DELETE', body) as never) as Promise<Response>;
const critiques = (query: Record<string, string>) => {
	const base = event('PUT', '');
	return GET({
		...base,
		url: new URL(`https://www.v10r.test/?${new URLSearchParams(query)}`),
	} as never) as Promise<Response>;
};
const refusal = async (response: Response) => [response.status, (await response.json()).error.code];

describe('rating a seed whose type switches on nothing else', () => {
	it('saves, lists and withdraws', async () => {
		expect((await put({ seed, stars: 4, critique: ' Good\r\nwork ' })).status).toBe(204);
		const listed = await critiques({ seedType: seed.type, seedId: seed.id });
		expect(await listed.json()).toMatchObject({
			data: { critiques: [{ authorName: 'Ada', isOwn: true, stars: 4, critique: 'Good\nwork' }], nextCursor: null },
		});
		expect((await withdraw({ seed })).status).toBe(204);
		expect(await db.select().from(tribe)).toMatchObject([{ ratingCount: 0, ratingTotal: 0 }]);
	});
});

describe('what the endpoints refuse without a trace', () => {
	it.each([
		['no session', () => put({ seed, stars: 4 }, false), 401, 'unauthorized'],
		['no JSON', () => put('{'), 400, 'invalid_body'],
		['too much', () => put({ seed, stars: 4, critique: 'x'.repeat(20_000) }), 413, 'payload_too_large'],
		['no stars', () => put({ seed }), 400, 'validation_failed'],
		['six stars', () => put({ seed, stars: 6 }), 400, 'validation_failed'],
		['half a star', () => put({ seed, stars: 2.5 }), 400, 'validation_failed'],
		['an unknown seed', () => put({ seed: { ...seed, id: 'missing' }, stars: 4 }), 404, 'seed_not_found'],
		[
			'a type without ratings',
			() => put({ seed: { type: 'article', id: 'comments' }, stars: 4 }),
			403,
			'action_not_enabled',
		],
		['critiques of that type', () => critiques({ seedType: 'article', seedId: 'comments' }), 403, 'action_not_enabled'],
		['an adult seed', () => put({ seed: { ...seed, id: 'adult' }, stars: 4 }), 403, 'age_restricted'],
		['critiques of an adult seed', () => critiques({ seedType: 'pattern', seedId: 'adult' }), 403, 'age_restricted'],
		['critiques of no seed', () => critiques({}), 400, 'validation_failed'],
	] as const)('%s', async (_, ask, status, code) => {
		expect(await refusal(await ask())).toEqual([status, code]);
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('another word for a hidden critique', async () => {
		await put({ seed, stars: 1, critique: 'Rude' });
		await db.update(tribeRating).set({ critiqueStatus: 'hidden' });
		expect(await refusal(await put({ seed, stars: 1, critique: 'Ruder' }))).toEqual([409, 'critique_moderated']);
	});
});

describe('a seed the community raised to 18', () => {
	it('is no longer rated or read, and the own rating can still be withdrawn', async () => {
		await put({ seed, stars: 4, critique: 'Good work' });
		await db.update(tribe).set({ communityAgeLevel: 18 });

		expect(await refusal(await put({ seed, stars: 1 }))).toEqual([403, 'age_restricted']);
		expect(await refusal(await critiques({ seedType: seed.type, seedId: seed.id }))).toEqual([403, 'age_restricted']);
		expect(await db.select().from(tribe)).toMatchObject([{ ratingCount: 1, ratingTotal: 4 }]);

		expect((await withdraw({ seed })).status).toBe(204);
		expect(await db.select().from(tribeRating)).toEqual([]);
	});
});

describe('how often one person may ask', () => {
	it('stops a list reader after the allowance of a minute', async () => {
		const answers: number[] = [];
		for (let ask = 0; ask < 61; ask += 1) {
			answers.push((await critiques({ seedType: seed.type, seedId: seed.id })).status);
		}
		expect(answers.filter((status) => status === 200)).toHaveLength(60);
		expect(answers.at(-1)).toBe(429);
	});
});
