import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { writeWhileGranted } from '#lib/server/granted-write.ts';
import { makeUser } from './fixtures';

export const ENTRY_TABLE = `
CREATE SCHEMA proof;
CREATE TABLE proof.entry (title text PRIMARY KEY, author_id text NOT NULL);
`;

const AUTHOR = makeUser({ id: 'author-1' });
const OPERATOR = makeUser({ id: 'operator-1' });
/** Holds the same right throughout, so a check that forgets to ask whose right it is stays allowed. */
const COLLEAGUE = makeUser({ id: 'colleague-1' });
const RIGHT = { userId: AUTHOR.id, kind: 'blog-author' as const };

interface EntryEvent {
	request: Request;
	locals: App.Locals;
}
type Handler = (event: EntryEvent) => Promise<object>;

const BODIES = {
	form: (title: string) => new URLSearchParams({ title }),
	json: (title: string) => JSON.stringify({ title }),
};

export interface EntryPoint {
	accepts: keyof typeof BODIES;
	handle: Handler;
}

export interface EntryPointDecision {
	answer: 'allowed' | 'refused';
	/** Every row the request left, as `<title> by <author>`, with the title it sent shown as `entry`. */
	stored: string[];
	/** Every announcement the request made, in the same form without the author. */
	announced: string[];
}

const ALLOWED: EntryPointDecision = { answer: 'allowed', stored: ['entry by author-1'], announced: ['entry'] };
const REFUSED: EntryPointDecision = { answer: 'refused', stored: [], announced: [] };

/** What every entry point has to decide around one revocation. */
export const AROUND_THE_REVOCATION = {
	'before it': ALLOWED,
	'begun before it, decided after it': REFUSED,
	'begun after it': REFUSED,
};

/** A `Response` and a failed form action both carry a status; a form action that succeeded carries none. */
function answerIn(result: object): EntryPointDecision['answer'] {
	if ('status' in result) {
		if (result.status === 403) return 'refused';
		if (result.status !== 201) throw new Error(`Neither allowed nor refused: ${result.status}`);
	}
	return 'allowed';
}

interface RightsStore {
	listActiveGrantKinds: (userId: string) => Promise<App.Locals['grants']>;
	revokeCapability: (revocation: typeof RIGHT & { actor: Pick<typeof OPERATOR, 'id' | 'email'> }) => Promise<void>;
}

export function publishing(db: DbHandle, { listActiveGrantKinds, revokeCapability }: RightsStore) {
	const announced: string[] = [];
	const announce = (title: string) => void announced.push(title);
	const store = (handle: Pick<DbHandle, 'execute'>, title: string, authorId: string) =>
		handle.execute(sql`INSERT INTO proof.entry (title, author_id) VALUES (${title}, ${authorId})`);

	/** The one place that decides. The entry points only translate its answer. */
	async function publishEntry(userId: string, title: string): Promise<boolean> {
		const { granted } = await writeWhileGranted(db, { userId, kind: RIGHT.kind }, (tx) => store(tx, title, userId));
		if (granted) announce(title);
		return granted;
	}

	async function requestBegun(): Promise<App.Locals> {
		return {
			user: AUTHOR,
			session: { id: 'ses_author' },
			grants: await listActiveGrantKinds(AUTHOR.id),
		} as unknown as App.Locals;
	}

	/** Sends one request and reads the answer together with everything it left behind. */
	async function decide({ accepts, handle }: EntryPoint, locals: App.Locals): Promise<EntryPointDecision> {
		const title = randomUUID();
		const leftBehind = (texts: string[]) =>
			texts.filter((text) => text.includes(title)).map((text) => text.replace(title, 'entry'));
		const request = new Request('https://v10r.test/entries', { method: 'POST', body: BODIES[accepts](title) });
		const answer = answerIn(await handle({ request, locals }));
		const rows = rowsOf<{ entry: string }>(
			await db.execute(sql`SELECT title || ' by ' || author_id AS entry FROM proof.entry ORDER BY title`),
		);
		return { answer, stored: leftBehind(rows.map(({ entry }) => entry)), announced: leftBehind(announced) };
	}

	return {
		announce,
		publishEntry,
		storeUnchecked: (title: string, authorId: string) => store(db, title, authorId),
		requestBegun,
		decide,
		revoke: () => revokeCapability({ ...RIGHT, actor: { id: OPERATOR.id, email: OPERATOR.email } }),

		async startWithTheRight(): Promise<void> {
			announced.length = 0;
			await db.execute(sql`TRUNCATE proof.entry, ${user} CASCADE`);
			await db.insert(user).values([AUTHOR, OPERATOR, COLLEAGUE]);
			await db.insert(grant).values([
				{ id: 'grt_author', ...RIGHT, grantedBy: OPERATOR.id },
				{ id: 'grt_colleague', ...RIGHT, userId: COLLEAGUE.id, grantedBy: OPERATOR.id },
			]);
			await db.insert(session).values({
				id: 'ses_author',
				userId: AUTHOR.id,
				token: 'author-token',
				expiresAt: new Date(Date.now() + 3_600_000),
			});
		},
	};
}

/** Sends every entry point the same requests around one and the same revocation. */
export async function decisionsAroundOneRevocation(
	{ decide, requestBegun, revoke }: ReturnType<typeof publishing>,
	entryPoints: readonly EntryPoint[],
): Promise<Record<keyof typeof AROUND_THE_REVOCATION, EntryPointDecision>[]> {
	const askAll = async (locals: App.Locals) => {
		const decisions: EntryPointDecision[] = [];
		for (const entryPoint of entryPoints) decisions.push(await decide(entryPoint, locals));
		return decisions;
	};

	const begunBefore = await requestBegun();
	const before = await askAll(begunBefore);
	await revoke();
	const overtaken = await askAll(begunBefore);
	const after = await askAll(await requestBegun());

	return entryPoints.map((_, index) => ({
		'before it': before[index],
		'begun before it, decided after it': overtaken[index],
		'begun after it': after[index],
	}));
}
