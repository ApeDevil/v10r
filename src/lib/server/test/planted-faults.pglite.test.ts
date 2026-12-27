import type { PGlite } from '@electric-sql/pglite';
import { fail } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedRedis, startCacheInstance } from '#lib/server/cache/shared-redis.fixture.ts';
import { createWithdrawableSource, type WithdrawableSource } from '#lib/server/cache/withdrawable-source.fixture.ts';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import { type BoundRequest, bindRequest } from '#lib/state/bound-request.ts';
import { type FieldChoice, mergeFields } from '#lib/state/field-merge.ts';
import { sharedTrip, type Trip } from '#lib/state/shared-trip.fixture.ts';
import { CreateRefusedError, type NoteDraft, noteStore, REPLAY_TABLES } from './replay-after-deletion.fixture';
import * as adapters from './same-decision.adapter';
import {
	AROUND_THE_REVOCATION,
	decisionsAroundOneRevocation,
	ENTRY_TABLE,
	type EntryPoint,
	type EntryPointDecision,
	publishing,
} from './same-decision.fixture';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('./db');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const example = publishing(db, await import('#lib/server/auth/grants.ts'));

beforeAll(async () => {
	await (db as unknown as { $client: PGlite }).$client.exec(ENTRY_TABLE + REPLAY_TABLES);
});

/**
 * One guarantee with correct variants, faulty variants and the checks that tell them apart. The
 * faults are stand-ins written here; nothing a product path imports can switch one on.
 */
interface Guarantee<Variant> {
	correct: Record<string, Variant>;
	/** Each fault with the checks that have to notice it. Every other check has to stay quiet. */
	faulty: Record<string, { variant: Variant; noticedBy: readonly string[] }>;
	/** Answers whether the guarantee holds. A check that throws has crashed and noticed nothing. */
	checks: Record<string, (variant: Variant) => Promise<boolean>>;
}

async function alarmsFor<Variant>({ checks }: Guarantee<Variant>, variant: Variant): Promise<string[]> {
	const alarms: string[] = [];
	for (const [name, holds] of Object.entries(checks)) {
		if (!(await holds(variant))) alarms.push(name);
	}
	return alarms;
}

const failsWith = (reason: string, attempt: Promise<unknown>) =>
	attempt.then(
		() => false,
		(error: Error) => {
			if (error.message !== reason) throw error;
			return true;
		},
	);

type CacheInstance = Awaited<ReturnType<typeof startCacheInstance>>;

interface WithdrawableReader {
	read: (instance: CacheInstance, source: WithdrawableSource) => Promise<string | null>;
	purge?: (instance: CacheInstance, redis: ReturnType<typeof createSharedRedis>) => Promise<unknown>;
}

const ARTICLE = { id: 'article' };
const TTL_SECONDS = 60;
const articles = (instance: CacheInstance) =>
	instance.definePolicy({ namespace: 'articles', ttl: TTL_SECONDS, staleFor: 600, scope: 'shared', jitter: 0 });

const readingWith =
	(revisionFrom: (source: WithdrawableSource) => () => Promise<string | null>): WithdrawableReader['read'] =>
	async (instance, source) =>
		(await instance.readWithdrawable(articles(instance), ARTICLE, revisionFrom(source), source.text))?.value ?? null;
const readingWithRevision = readingWith((source) => source.revision);

const lastRevision = new WeakMap<WithdrawableSource, string | null>();

const withdrawnContentStaysGone: Guarantee<WithdrawableReader> = {
	correct: {
		'checks the revision on every read': { read: readingWithRevision },
		'keeps no copy at all': {
			read: async (_instance, source) => ((await source.revision()) === null ? null : source.text()),
		},
	},
	faulty: {
		'only deletes the cached copy': {
			variant: {
				read: async (instance, source) =>
					instance.readThrough(articles(instance), ARTICLE, source.text).then(
						({ value }) => value,
						() => null,
					),
				purge: async (instance, redis) => {
					instance.clearLocalCache();
					await redis.del(instance.cacheKey(articles(instance), ARTICLE));
				},
			},
			noticedBy: ['another instance', 'a late refresh', 'an unreadable revision'],
		},
		'leaves the revision out of the key': {
			variant: {
				read: async (instance, source) => {
					if ((await source.revision()) === null) return null;
					return (await instance.readThrough(articles(instance), ARTICLE, source.text)).value;
				},
			},
			noticedBy: ['a corrected text'],
		},
		'remembers the revision': {
			variant: {
				read: readingWith((source) => async () => {
					const known = lastRevision.get(source) ?? (await source.revision());
					lastRevision.set(source, known);
					return known;
				}),
			},
			noticedBy: ['the next read', 'another instance', 'a late refresh', 'a corrected text', 'an unreadable revision'],
		},
		'falls back to the last revision it saw': {
			variant: {
				read: readingWith((source) => async () => {
					const revision = await source.revision().catch(() => lastRevision.get(source) ?? null);
					lastRevision.set(source, revision);
					return revision;
				}),
			},
			noticedBy: ['an unreadable revision'],
		},
		'withdraws everything': {
			variant: { read: async () => null },
			noticedBy: ['published text', 'a corrected text', 'an unreadable revision'],
		},
	},
	checks: {
		'published text': async (reader) => {
			const { read } = await published(reader);
			return (await read()) === 'first' && (await read()) === 'first';
		},
		'the next read': async (reader) => {
			const { read, withdraw } = await published(reader);
			await read();
			await withdraw();
			return (await read()) === null;
		},
		'another instance': async (reader) => {
			const { read, readElsewhere, withdraw } = await published(reader);
			await read();
			await readElsewhere();
			await withdraw();
			return (await readElsewhere()) === null;
		},
		'a late refresh': async (reader) => {
			vi.useFakeTimers({ toFake: ['Date'] });
			try {
				const { read, withdraw, source, instance } = await published(reader);
				await read();
				vi.setSystemTime(Date.now() + (TTL_SECONDS + 1) * 1000);
				const answer = source.holdAnswers();
				const loads = source.asked.text;
				const loading = () => vi.waitUntil(() => source.asked.text > loads, { timeout: 200 }).catch(() => {});
				const reading = read();
				await Promise.race([reading, loading()]);
				const refresh = instance.settleTail();
				await loading();
				await withdraw();
				answer();
				await Promise.all([reading, refresh]);
				return (await read()) === null;
			} finally {
				vi.useRealTimers();
			}
		},
		'a corrected text': async (reader) => {
			const { read, withdraw, source } = await published(reader);
			await read();
			await withdraw();
			await read();
			source.publish('corrected');
			return (await read()) === 'corrected';
		},
		'an unreadable revision': async (reader) => {
			const { read, source } = await published(reader);
			await read();
			source.fail(true);
			return failsWith('source down', read());
		},
	},
};

async function published({ read, purge }: WithdrawableReader) {
	const redis = createSharedRedis();
	const [instance, other] = [await startCacheInstance(redis), await startCacheInstance(redis)];
	const source = createWithdrawableSource();
	return {
		source,
		instance,
		read: () => read(instance, source),
		readElsewhere: () => read(other, source),
		async withdraw() {
			source.withdraw();
			await purge?.(instance, redis);
		},
	};
}

const ACCOUNT = 'account-1';
const HOUR = 3_600;
const WINDOW = 24 * HOUR;
const ONE_KEY = '00000000-0000-4000-8000-000000000000';

type NoteStore = ReturnType<typeof noteStore>;

/** The clock is moved by the check, because the protection window lasts a day. */
function deletedNotesStayDeleted(db: DbHandle): Guarantee<NoteStore> {
	let secondsLater = 0;
	const at = (offset = 0) =>
		noteStore(db, () => sql`(clock_timestamp() + ${secondsLater + offset} * interval '1 second')`);
	const real = at();
	const store: NoteStore = {
		create: (...request) => at().create(...request),
		remove: (...note) => real.remove(...note),
		pruneReceipts: () => at().pruneReceipts(),
	};
	const askFor = (title: string) =>
		bindRequest({
			title,
			issuedAt: new Date(Date.now() + secondsLater * 1000).toISOString(),
		} satisfies NoteDraft);
	const titles = async () =>
		rowsOf<{ title: string }>(await db.execute(sql`SELECT title FROM replay.note`)).map(({ title }) => title);
	const startEmpty = async () => {
		secondsLater = 0;
		await db.execute(sql`TRUNCATE replay.note, replay.create_receipt`);
	};
	const createdThenDeleted = async ({ create, remove }: NoteStore) => {
		await startEmpty();
		const request = askFor('plan');
		const { noteId } = await create(ACCOUNT, request);
		await remove(ACCOUNT, noteId);
		return { request, noteId };
	};
	const staysDeletedAfter = async (variant: NoteStore, elapsed: number) => {
		const { request } = await createdThenDeleted(variant);
		secondsLater = elapsed;
		await variant.pruneReceipts();
		await variant.create(ACCOUNT, request).catch(expectRefusal);
		return (await titles()).length === 0;
	};

	return {
		correct: {
			'prunes receipts after the window': store,
			'keeps receipts for good': { ...store, pruneReceipts: async () => 0 },
		},
		faulty: {
			'forgets the receipt with the note': {
				variant: {
					...store,
					remove: async (accountId, noteId) => {
						await store.remove(accountId, noteId);
						await db.execute(sql`DELETE FROM replay.create_receipt WHERE note_id = ${noteId}`);
					},
				},
				noticedBy: ['a retry at once', 'a retry before the window ends', 'the answer to a retry'],
			},
			'gives the retry a new key': {
				variant: {
					...store,
					create: (accountId, { body }) => store.create(accountId, bindRequest(JSON.parse(body))),
				},
				noticedBy: ['a retry at once', 'a retry before the window ends', 'the answer to a retry'],
			},
			'prunes an hour early': {
				variant: { ...store, pruneReceipts: () => at(HOUR).pruneReceipts() },
				noticedBy: ['a retry before the window ends'],
			},
			'renews an old request instead of refusing it': {
				variant: {
					...store,
					create: (accountId, request: BoundRequest) =>
						store.create(accountId, request).catch((refusal) => {
							expectRefusal(refusal);
							return store.create(accountId, askFor((JSON.parse(request.body) as NoteDraft).title));
						}),
				},
				noticedBy: ['a retry after the window'],
			},
			'says the deleted note is still there': {
				variant: {
					...store,
					create: async (...request) => ({ ...(await store.create(...request)), noteExists: true }),
				},
				noticedBy: ['the answer to a retry'],
			},
			'deletes for whoever asks': {
				variant: {
					...store,
					remove: async (_accountId, noteId) => {
						await db.execute(sql`DELETE FROM replay.note WHERE id = ${noteId}`);
					},
				},
				noticedBy: ['a delete by another account'],
			},
			'uses one key for every request of an account': {
				variant: {
					...store,
					create: (accountId, request) => store.create(accountId, { ...request, idempotencyKey: ONE_KEY }),
				},
				noticedBy: ['a new note on purpose'],
			},
		},
		checks: {
			'a retry at once': (variant) => staysDeletedAfter(variant, 0),
			'a retry before the window ends': (variant) => staysDeletedAfter(variant, WINDOW - 60),
			'a retry after the window': (variant) => staysDeletedAfter(variant, WINDOW + 1),
			'the answer to a retry': async (variant) => {
				const { request, noteId } = await createdThenDeleted(variant);
				const answer = await variant.create(ACCOUNT, request);
				return answer.repeated && answer.noteId === noteId && !answer.noteExists;
			},
			'a delete by another account': async (variant) => {
				await startEmpty();
				const { noteId } = await variant.create(ACCOUNT, askFor('plan'));
				await variant.remove('account-2', noteId);
				return (await titles()).length === 1;
			},
			'a new note on purpose': async (variant) => {
				await createdThenDeleted(variant);
				await variant.create(ACCOUNT, askFor('plan')).catch(expectRefusal);
				return (await titles()).length === 1;
			},
		},
	};
}

function expectRefusal(refusal: unknown): void {
	if (!(refusal instanceof CreateRefusedError)) throw refusal;
}

type Publishing = ReturnType<typeof publishing>;

const actionThatTrustsTheStartOfTheRequest = ({ storeUnchecked, announce }: Publishing): EntryPoint => ({
	accepts: 'form',
	handle: async ({ request, locals }) => {
		const { user } = requireAuth(locals);
		const title = String((await request.formData()).get('title'));
		if (!locals.grants?.includes('blog-author')) return fail(403, { error: 'not permitted' });
		await storeUnchecked(title, user.id);
		announce(title);
		return { published: true };
	},
});

const endpointThatAnnouncesBeforeItAsks = ({ publishEntry, announce }: Publishing): EntryPoint =>
	adapters.apiEndpoint((userId, title) => {
		announce(title);
		return publishEntry(userId, title);
	});

function revokedRightStopsEveryEntryPoint(db: DbHandle, example: Publishing): Guarantee<EntryPoint> {
	const { publishEntry, storeUnchecked, announce, startWithTheRight } = example;
	const decidesAsExpected = (aspect: keyof EntryPointDecision) => async (entryPoint: EntryPoint) => {
		await startWithTheRight();
		const [decisions] = await decisionsAroundOneRevocation(example, [entryPoint]);
		return Object.entries(AROUND_THE_REVOCATION).every(
			([moment, expected]) => String(decisions[moment as keyof typeof decisions][aspect]) === String(expected[aspect]),
		);
	};

	return {
		correct: {
			'form action': adapters.formAction(publishEntry),
			'API endpoint': adapters.apiEndpoint(publishEntry),
		},
		faulty: {
			'trusts the right read when the request began': {
				variant: actionThatTrustsTheStartOfTheRequest(example),
				noticedBy: ['the answers', 'the stored entries', 'the announcements'],
			},
			'announces before it asks': {
				variant: endpointThatAnnouncesBeforeItAsks(example),
				noticedBy: ['the announcements'],
			},
			'asks whether anybody holds the right': {
				variant: adapters.apiEndpoint(async (userId, title) => {
					const holders = await db.execute(sql`SELECT 1 FROM ${grant} WHERE ${grant.revokedAt} IS NULL`);
					if (rowsOf(holders).length === 0) return false;
					await storeUnchecked(title, userId);
					announce(title);
					return true;
				}),
				noticedBy: ['the answers', 'the stored entries', 'the announcements'],
			},
			'stores the entry under another author': {
				variant: adapters.apiEndpoint(async (userId, title) => {
					const allowed = await publishEntry(userId, title);
					await db.execute(sql`UPDATE proof.entry SET author_id = 'operator-1' WHERE title = ${title}`);
					return allowed;
				}),
				noticedBy: ['the stored entries'],
			},
			'keeps what it refused': {
				variant: adapters.formAction(async (userId, title) => {
					const allowed = await publishEntry(userId, title);
					if (!allowed) await storeUnchecked(`refused ${title}`, userId);
					return allowed;
				}),
				noticedBy: ['the stored entries'],
			},
			'announces twice': {
				variant: adapters.formAction(async (userId, title) => {
					const allowed = await publishEntry(userId, title);
					if (allowed) announce(title);
					return allowed;
				}),
				noticedBy: ['the announcements'],
			},
			'refuses everyone': {
				variant: adapters.apiEndpoint(async () => false),
				noticedBy: ['the answers', 'the stored entries', 'the announcements'],
			},
		},
		checks: {
			'the answers': decidesAsExpected('answer'),
			'the stored entries': decidesAsExpected('stored'),
			'the announcements': decidesAsExpected('announced'),
		},
	};
}

type TripMerge = typeof mergeFields<Trip>;

/** Ada's save was stored first, so Bob's was refused as a conflict. */
async function refusedSave(merge: TripMerge, ada: Trip, bob: Trip) {
	const trip = sharedTrip(merge);
	const [first, second] = [await trip.open(), await trip.open()];
	await first.edit(ada);
	await second.edit(bob);
	return { ...trip, bob: second };
}

const keepMine = (field: string, mine: unknown, theirs: unknown): FieldChoice[] => [
	{ field, mine, theirs, keep: 'mine' },
];
const settleWith =
	(side: 'local' | 'remote'): TripMerge =>
	(sides, choices) => {
		const { content, contested } = mergeFields(sides, choices);
		if (content) return { content, contested };
		const chosen = Object.fromEntries(contested.map(({ field }) => [field, sides[side][field as keyof Trip]]));
		return { content: { ...sides.remote, ...chosen }, contested: [] };
	};

const conflictedEditsAreKept: Guarantee<TripMerge> = {
	correct: {
		'merges field by field': mergeFields,
		'lists contested fields in another order': (sides, choices) => {
			const merge = mergeFields(sides, choices);
			return merge.content ? merge : { content: null, contested: merge.contested.toReversed() };
		},
	},
	faulty: {
		'sends the whole stale document again': {
			variant: ({ local }) => ({ content: local, contested: [] }),
			noticedBy: [
				'separate edits',
				'one field changed twice',
				'a third write after the question',
				'an edit after a lost answer',
			],
		},
		'lets the last writer win': {
			variant: settleWith('local'),
			noticedBy: ['one field changed twice', 'a third write after the question'],
		},
		'lets the first writer win': {
			variant: settleWith('remote'),
			noticedBy: ['one field changed twice'],
		},
		'ignores the choice': {
			variant: (sides) => mergeFields(sides),
			noticedBy: ['the choice of the person'],
		},
		'forgets saves without an answer': {
			variant: (sides, choices) => mergeFields({ ...sides, sent: [] }, choices),
			noticedBy: ['an edit after a lost answer'],
		},
		'applies a choice to values nobody saw': {
			variant: (sides, choices = []) =>
				mergeFields(
					sides,
					choices.map((choice) => ({ ...choice, theirs: sides.remote[choice.field as keyof Trip] })),
				),
			noticedBy: ['a third write after the question'],
		},
		'asks about every difference': {
			variant: (sides, choices) => mergeFields({ ...sides, base: undefined, sent: [] }, choices),
			noticedBy: ['separate edits', 'an edit after a lost answer'],
		},
	},
	checks: {
		'separate edits': async (merge) => {
			const { server, bob } = await refusedSave(merge, { title: 'Rhine' }, { days: 5 });
			await bob.resolve();
			return server.content.title === 'Rhine' && server.content.days === 5;
		},
		'one field changed twice': async (merge) => {
			const { server, bob } = await refusedSave(merge, { title: 'Rhine' }, { title: 'Mosel' });
			const outcome = await bob.resolve();
			return (
				outcome === 'unresolved' && server.content.title === 'Rhine' && bob.editor.draft.content?.title === 'Mosel'
			);
		},
		'the choice of the person': async (merge) => {
			const { server, bob } = await refusedSave(merge, { title: 'Rhine' }, { title: 'Mosel' });
			await bob.resolve(keepMine('title', 'Mosel', 'Rhine'));
			return server.content.title === 'Mosel';
		},
		'a third write after the question': async (merge) => {
			const { server, write, bob } = await refusedSave(merge, { title: 'Rhine' }, { title: 'Mosel' });
			write({ title: 'Ahr' });
			await bob.resolve(keepMine('title', 'Mosel', 'Rhine'));
			return server.content.title === 'Ahr';
		},
		'an edit after a lost answer': async (merge) => {
			const { server, write, open } = sharedTrip(merge);
			const bob = await open();
			bob.loseNextAnswer();
			await bob.edit({ title: 'Mosel' });
			write({ city: 'Trier' });
			await bob.edit({ title: 'Trip' });
			await bob.resolve();
			return server.content.title === 'Trip' && server.content.city === 'Trier';
		},
	},
};

function describeGuarantee<Variant>(name: string, guarantee: Guarantee<Variant>): void {
	const { correct, faulty, checks } = guarantee;

	describe(name, () => {
		it.each(Object.keys(correct))('raises no alarm for the correct variant: %s', async (variant) => {
			expect(await alarmsFor(guarantee, correct[variant])).toEqual([]);
		});

		it.each(Object.keys(faulty))('is noticed, and by the expected checks only: %s', async (fault) => {
			const { variant, noticedBy } = faulty[fault];
			expect(noticedBy).not.toEqual([]);
			expect((await alarmsFor(guarantee, variant)).sort()).toEqual([...noticedBy].sort());
		});

		it('has a fault for every check', () => {
			const noticing = new Set(Object.values(faulty).flatMap(({ noticedBy }) => noticedBy));
			expect([...noticing].sort()).toEqual(Object.keys(checks).sort());
		});
	});
}

describeGuarantee('withdrawn content stays gone', withdrawnContentStaysGone);
describeGuarantee('a deleted note stays deleted', deletedNotesStayDeleted(db));
describeGuarantee('a revoked right stops every entry point', revokedRightStopsEveryEntryPoint(db, example));
describeGuarantee('edits in a conflict are kept', conflictedEditsAreKept);

describe('when each entry point gives itself away', () => {
	const formAction = adapters.formAction(example.publishEntry);
	const apiEndpoint = adapters.apiEndpoint(example.publishEntry);
	beforeEach(() => example.startWithTheRight());

	it('exposes an action that trusts the right read when the request began', async () => {
		const [action, endpoint] = await decisionsAroundOneRevocation(example, [
			actionThatTrustsTheStartOfTheRequest(example),
			apiEndpoint,
		]);

		expect(endpoint).toEqual(AROUND_THE_REVOCATION);
		expect(action).toEqual({
			...AROUND_THE_REVOCATION,
			'begun before it, decided after it': AROUND_THE_REVOCATION['before it'],
		});
	});

	it('exposes an endpoint that refuses correctly but has already announced the entry', async () => {
		const [action, endpoint] = await decisionsAroundOneRevocation(example, [
			formAction,
			endpointThatAnnouncesBeforeItAsks(example),
		]);
		const refusedTooLate = { answer: 'refused', stored: [], announced: ['entry'] };

		expect(action).toEqual(AROUND_THE_REVOCATION);
		expect(endpoint).toEqual({
			'before it': { ...AROUND_THE_REVOCATION['before it'], announced: ['entry', 'entry'] },
			'begun before it, decided after it': refusedTooLate,
			'begun after it': refusedTooLate,
		});
	});
});
