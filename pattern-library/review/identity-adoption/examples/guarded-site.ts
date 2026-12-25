import { randomUUID } from 'node:crypto';
import type { PGlite, Transaction } from '@electric-sql/pglite';

interface Sessions {
	get(token: string): Promise<{ personId: string } | null>;
	set(token: string, session: { personId: string }): Promise<void>;
	delete(token: string): Promise<void>;
}

interface Call {
	request: Request;
	url: URL;
	personId: string;
	target: string;
}

type Right = 'anyone' | 'signed-in' | 'author' | 'admin';
type Handler = (call: Call) => Promise<Response>;

const REQUEST_LIFE_MS = 14 * 86_400_000;
const TABLES = `
	create table if not exists person (id text primary key, name text not null);
	create table if not exists author_right (person_id text primary key references person(id));
	create table if not exists post (id uuid primary key, person_id text not null references person(id), title text not null);
	create table if not exists access_request (
		id uuid primary key, person_id text not null references person(id), message text not null, asked_at timestamptz not null,
		state text not null default 'open' check (state in ('open', 'approved', 'denied', 'expired'))
	);
	create unique index if not exists one_open_request on access_request (person_id) where state = 'open';
	create table if not exists audit_log (
		id bigint generated always as identity primary key,
		action text not null, actor_id text not null, target_id text not null, at timestamptz not null
	);
	create or replace function refuse_change() returns trigger language plpgsql as $$
	begin raise exception 'audit_log rows never change'; end $$;
	create or replace trigger audit_log_stays before update on audit_log for each row execute function refuse_change();
`;

const json = (status: number, body: unknown) => Response.json(body, { status });
const page = (title: string) =>
	new Response(`<!doctype html><title>${title}</title><h1>${title}</h1>`, {
		headers: { 'content-type': 'text/html; charset=utf-8' },
	});
const problem = (status: number, error: string) => json(status, { error });
const redirect = (location: string, cookie?: string) =>
	new Response(null, { status: 303, headers: { location, ...(cookie ? { 'set-cookie': cookie } : {}) } });

function tokenOf(request: Request): string | null {
	const pairs = (request.headers.get('cookie') ?? '').split(';').map((pair) => pair.trim());
	return pairs.find((pair) => pair.startsWith('session='))?.slice('session='.length) || null;
}

function pathOnThisSite(wanted: string | null, origin: string): string {
	if (!wanted?.startsWith('/')) return '/members';
	const target = URL.canParse(wanted, origin) ? new URL(wanted, origin) : null;
	return target?.origin === origin ? `/${`${target.pathname}${target.search}`.replace(/^\/+/, '')}` : '/members';
}

async function openGuardedSite({
	db,
	sessions,
	admins,
	now,
}: {
	db: PGlite;
	sessions: Sessions;
	admins: string[];
	now: () => number;
}) {
	await db.exec(TABLES);
	const present = () => new Date(now());
	const oldestOpen = () => new Date(now() - REQUEST_LIFE_MS);
	const isAdmin = (personId: string) => admins.includes(personId);
	const isAuthor = async (personId: string) =>
		(await db.query('select 1 from author_right where person_id = $1', [personId])).rows.length > 0;

	const allowed: Record<Right, (personId: string) => boolean | Promise<boolean>> = {
		anyone: () => true,
		'signed-in': () => true,
		author: (personId) => isAdmin(personId) || isAuthor(personId),
		admin: isAdmin,
	};

	const record = (tx: Transaction, action: string, actor: string, target: string) =>
		tx.query('insert into audit_log (action, actor_id, target_id, at) values ($1, $2, $3, $4)', [
			action,
			actor,
			target,
			present(),
		]);

	const expire = async (personId: string | null = null) =>
		(
			await db.query(
				`update access_request set state = 'expired' where state = 'open' and asked_at < $1 and ($2::text is null or person_id = $2) returning id`,
				[oldestOpen(), personId],
			)
		).rows.length;

	const decide =
		(state: 'approved' | 'denied'): Handler =>
		({ personId, target }) =>
			db.transaction(async (tx) => {
				const { rows } = await tx.query<{ person_id: string }>(
					`update access_request set state = $1 where id::text = $2 and state = 'open' and asked_at >= $3 returning person_id`,
					[state, target, oldestOpen()],
				);
				if (!rows[0]) {
					const known = await tx.query('select 1 from access_request where id::text = $1', [target]);
					return known.rows.length > 0 ? problem(409, 'not open any more') : problem(404, 'not found');
				}
				if (state === 'approved')
					await tx.query('insert into author_right values ($1) on conflict do nothing', [rows[0].person_id]);
				await record(tx, `access_request.${state}`, personId, rows[0].person_id);
				return json(200, { state });
			});

	const routes: [method: string, path: RegExp, right: Right, handler: Handler][] = [
		['GET', /^\/$/, 'anyone', async () => page('Welcome')],
		[
			'POST',
			/^\/login$/,
			'anyone',
			async ({ request, url }) => {
				const form = new URLSearchParams(await request.text());
				const { rows } = await db.query<{ id: string }>('select id from person where id = $1', [form.get('personId')]);
				if (!rows[0]) return problem(400, 'unknown person');
				const token = randomUUID() + randomUUID();
				await sessions.set(token, { personId: rows[0].id });
				const cookie = `session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`;
				return redirect(pathOnThisSite(form.get('returnTo'), url.origin), cookie);
			},
		],
		[
			'POST',
			/^\/logout$/,
			'anyone',
			async ({ request }) => {
				const token = tokenOf(request);
				if (token) await sessions.delete(token);
				return redirect('/', 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
			},
		],
		['GET', /^\/members$/, 'signed-in', async () => page('Members')],
		['GET', /^\/admin$/, 'admin', async () => page('Admin')],
		[
			'POST',
			/^\/api\/posts$/,
			'author',
			async ({ request, personId }) => {
				const { title } = (await request.json().catch(() => null)) ?? {};
				if (typeof title !== 'string' || !title.trim()) return problem(400, 'title is missing');
				const id = randomUUID();
				await db.query('insert into post values ($1, $2, $3)', [id, personId, title]);
				return json(201, { id });
			},
		],
		[
			'DELETE',
			/^\/api\/posts\/([^/]+)$/,
			'author',
			async ({ personId, target }) => {
				const { rows } = await db.query(
					'delete from post where id::text = $1 and ($2 or person_id = $3) returning id',
					[target, isAdmin(personId), personId],
				);
				return rows.length > 0 ? json(200, {}) : problem(404, 'not found');
			},
		],
		[
			'POST',
			/^\/api\/access-requests$/,
			'signed-in',
			async ({ request, personId }) => {
				const { message } = (await request.json().catch(() => null)) ?? {};
				if (typeof message !== 'string') return problem(400, 'message is missing');
				if (await isAuthor(personId)) return problem(409, 'already an author');
				await expire(personId);
				const { rows } = await db.query<{ id: string }>(
					`insert into access_request (id, person_id, message, asked_at) values ($1, $2, $3, $4)
					 on conflict (person_id) where state = 'open' do nothing returning id`,
					[randomUUID(), personId, message, present()],
				);
				return rows[0] ? json(201, { id: rows[0].id }) : problem(409, 'a request is open');
			},
		],
		[
			'GET',
			/^\/api\/access-requests$/,
			'admin',
			async () => {
				const { rows } = await db.query(
					`select id, person_id as "personId", message from access_request where state = 'open' and asked_at >= $1 order by asked_at`,
					[oldestOpen()],
				);
				return json(200, rows);
			},
		],
		['POST', /^\/api\/access-requests\/([^/]+)\/approve$/, 'admin', decide('approved')],
		['POST', /^\/api\/access-requests\/([^/]+)\/deny$/, 'admin', decide('denied')],
		[
			'DELETE',
			/^\/api\/authors\/([^/]+)$/,
			'admin',
			({ personId, target }) =>
				db.transaction(async (tx) => {
					const { rows } = await tx.query('delete from author_right where person_id = $1 returning person_id', [
						target,
					]);
					if (rows.length === 0) return problem(404, 'not found');
					await record(tx, 'author_right.withdrawn', personId, target);
					return json(200, {});
				}),
		],
	];

	async function answer(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const api = url.pathname.startsWith('/api/');
		if (request.method !== 'GET' && request.headers.get('origin') !== url.origin)
			return problem(403, 'request from another site');
		for (const [method, path, right, handler] of routes) {
			const match = path.exec(url.pathname);
			if (method !== request.method || !match) continue;
			if (right === 'anyone') return handler({ request, url, personId: '', target: '' });
			const token = tokenOf(request);
			const session = token ? await sessions.get(token).catch(() => null) : null;
			if (!session)
				return api
					? problem(401, 'sign in first')
					: redirect(`/login?returnTo=${encodeURIComponent(url.pathname + url.search)}`);
			if (!(await allowed[right](session.personId)))
				return api ? problem(403, 'not allowed') : new Response('Not found', { status: 404 });
			return handler({ request, url, personId: session.personId, target: match[1] ?? '' });
		}
		return problem(404, 'not found');
	}

	return {
		handle: (request: Request) => answer(request).catch(() => problem(503, 'try again later')),
		addPerson: async ({ id, name }: { id: string; name: string }) =>
			void (await db.query('insert into person values ($1, $2)', [id, name])),
		expireRequests: () => expire(),
	};
}

export { openGuardedSite as open };
