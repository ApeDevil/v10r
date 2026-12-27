import { type ActionFailure, fail, isActionFailure } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { listActiveGrantKinds, revokeCapability } from '#lib/server/auth/grants.ts';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { writeWhileGranted } from '#lib/server/granted-write.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { guardApiUser, requireAuth } from '#lib/server/http/guards.ts';
import { apiCreated, apiError } from '#lib/server/http/response.ts';
import { makeUser } from './fixtures';

export const ENTRY_TABLE = `
CREATE SCHEMA proof;
CREATE TABLE proof.entry (title text PRIMARY KEY, author_id text NOT NULL);
`;

const AUTHOR = makeUser({ id: 'author-1' });
const OPERATOR = makeUser({ id: 'operator-1' });
const RIGHT = { userId: AUTHOR.id, kind: 'blog-author' as const };

interface EntryEvent {
	request: Request;
	locals: App.Locals;
}
type Handler = (event: EntryEvent) => Promise<Response | ActionFailure | object>;

const BODIES = {
	form: (title: string) => new URLSearchParams({ title }),
	json: (title: string) => JSON.stringify({ title }),
};

export interface EntryPoint {
	accepts: keyof typeof BODIES;
	handle: Handler;
}

export interface Decision {
	answer: 'allowed' | 'refused';
	stored: boolean;
	announced: boolean;
}

const ALLOWED: Decision = { answer: 'allowed', stored: true, announced: true };
const REFUSED: Decision = { answer: 'refused', stored: false, announced: false };

/** What every entry point has to decide around one revocation. */
export const AROUND_THE_REVOCATION = {
	'before it': ALLOWED,
	'begun before it, decided after it': REFUSED,
	'begun after it': REFUSED,
};

function decisionIn(result: Awaited<ReturnType<Handler>>): Decision['answer'] {
	if (result instanceof Response || isActionFailure(result)) {
		if (result.status === 403) return 'refused';
		if (result.status !== 201) throw new Error(`Neither allowed nor refused: ${result.status}`);
	}
	return 'allowed';
}

export function publishing(db: DbHandle) {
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

	const formAction: Handler = async ({ request, locals }) => {
		const { user: caller } = requireAuth(locals);
		const command = await readCommandFields(request, ['title']);
		if (!command.ok) return fail(400, { error: 'title required' });
		if (!(await publishEntry(caller.id, command.fields.title))) return fail(403, { error: 'not permitted' });
		return { published: true };
	};

	const apiEndpoint: Handler = async ({ request, locals }) => {
		const guard = guardApiUser(locals);
		if ('error' in guard) return guard.error;
		const { title } = (await request.json()) as { title: string };
		if (!(await publishEntry(guard.user.id, title))) return apiError(403, 'forbidden_no_grant', 'Not permitted');
		return apiCreated({ title });
	};

	const actionThatTrustsTheStartOfTheRequest: Handler = async ({ request, locals }) => {
		const { user: caller } = requireAuth(locals);
		const title = String((await request.formData()).get('title'));
		if (!locals.grants?.includes(RIGHT.kind)) return fail(403, { error: 'not permitted' });
		await store(db, title, caller.id);
		announce(title);
		return { published: true };
	};

	const endpointThatAnnouncesBeforeItAsks: Handler = async (event) => {
		const { title } = (await event.request.clone().json()) as { title: string };
		announce(title);
		return apiEndpoint(event);
	};

	async function requestBegun(): Promise<App.Locals> {
		return {
			user: AUTHOR,
			session: { id: 'ses_author' },
			grants: await listActiveGrantKinds(AUTHOR.id),
		} as unknown as App.Locals;
	}

	let requests = 0;

	/** Sends one request and reads the answer together with everything it left behind. */
	async function decide({ accepts, handle }: EntryPoint, locals: App.Locals): Promise<Decision> {
		const title = `entry-${++requests}`;
		const request = new Request('https://v10r.test/entries', { method: 'POST', body: BODIES[accepts](title) });
		const answer = decisionIn(await handle({ request, locals }));
		const stored = rowsOf(await db.execute(sql`SELECT 1 FROM proof.entry WHERE title = ${title}`)).length === 1;
		return { answer, stored, announced: announced.includes(title) };
	}

	return {
		formAction: { accepts: 'form', handle: formAction },
		apiEndpoint: { accepts: 'json', handle: apiEndpoint },
		actionThatTrustsTheStartOfTheRequest: { accepts: 'form', handle: actionThatTrustsTheStartOfTheRequest },
		endpointThatAnnouncesBeforeItAsks: { accepts: 'json', handle: endpointThatAnnouncesBeforeItAsks },
		requestBegun,
		decide,
		revoke: () => revokeCapability({ ...RIGHT, actor: { id: OPERATOR.id, email: OPERATOR.email } }),

		async startWithTheRight(): Promise<void> {
			announced.length = 0;
			await db.execute(sql`TRUNCATE proof.entry, ${user} CASCADE`);
			await db.insert(user).values([AUTHOR, OPERATOR]);
			await db.insert(grant).values({ id: 'grt_author', ...RIGHT, grantedBy: OPERATOR.id });
			await db.insert(session).values({
				id: 'ses_author',
				userId: AUTHOR.id,
				token: 'author-token',
				expiresAt: new Date(Date.now() + 3_600_000),
			});
		},
	} as const;
}

/** Sends every entry point the same requests around one and the same revocation. */
export async function decisionsAroundOneRevocation(
	{ decide, requestBegun, revoke }: ReturnType<typeof publishing>,
	entryPoints: readonly EntryPoint[],
): Promise<Record<keyof typeof AROUND_THE_REVOCATION, Decision>[]> {
	const askAll = async (locals: App.Locals) => {
		const decisions: Decision[] = [];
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
