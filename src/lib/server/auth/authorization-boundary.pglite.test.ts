import type { RequestEvent } from '@sveltejs/kit';
import { makeSignature } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { post } from '#lib/server/db/schema/blog/index.ts';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.ENCRYPTION_KEY = 'fa'.repeat(32);
process.env.ADMIN_USER_ID = 'usr_boundary_admin';
for (const name of ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
	process.env[name] ||= 'test';
}

const store = vi.hoisted(() => ({
	entries: new Map<string, string>(),
	redisDown: false,
	databaseDown: false,
	statements: 0,
	codes: [] as string[],
}));

vi.mock('$app/env', () => ({ dev: false, building: false, browser: false, version: 'test' }));
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb({ logger: { logQuery: () => store.statements++ } });
	return {
		db: new Proxy(db, {
			get(target, property) {
				if (store.databaseDown) throw new Error('synthetic database outage');
				const value = Reflect.get(target, property);
				return typeof value === 'function' ? value.bind(target) : value;
			},
		}),
	};
});
vi.mock('#lib/server/cache/index.ts', async (original) => {
	const reach = <T>(answer: () => T) => {
		if (store.redisDown) throw new Error('synthetic Redis outage');
		return answer();
	};
	return {
		...(await original<object>()),
		redis: {
			get: async (key: string) => reach(() => store.entries.get(key) ?? null),
			set: async (key: string, value: unknown) => reach(() => void store.entries.set(key, String(value))),
			del: async (key: string) => reach(() => void store.entries.delete(key)),
			exists: async (...keys: string[]) => reach(() => keys.filter((key) => store.entries.has(key)).length),
		},
	};
});
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => store.codes.push(code),
	magicLinkTemplate: (url: string) => url,
	factorChangeTemplate: (label: string) => label,
}));

const { with_request_store: withRequestStore } = (await import('@sveltejs/kit/internal/server' as string)) as {
	with_request_store(store: { event: RequestEvent; state: object }, run: () => Promise<Response>): Promise<Response>;
};
const { handle } = await import('../../../hooks.server');
const { db } = await import('#lib/server/db/index.ts');
const { onFactorChanged } = await import('./factor-changes');

const accountData = await import('../../../routes/api/account/data/+server');
const blogPost = await import('../../../routes/api/blog/posts/[id]/+server');
const userGrants = await import('../../../routes/api/admin/users/[id]/grants/+server');
const adminUsers = await import('../../../routes/[[locale=locale]]/admin/users/+page.server');

const SESSION_CACHE = 'better-auth.session_data';
const SESSION_COOKIE_MAX_AGE_MS = 5 * 60 * 1000;

type Operation = (event: never) => unknown;
interface Call {
	path: string;
	method?: string;
	params?: Record<string, string>;
	operation?: Operation;
	body?: BodyInit;
	contentType?: string;
	routeId?: string;
	requestedWith?: string | null;
}

async function answer(operation: Operation, event: RequestEvent): Promise<Response> {
	try {
		const result = await operation(event as never);
		return result instanceof Response ? result : Response.json(result ?? null);
	} catch (thrown) {
		const { status } = thrown as { status?: number };
		if (thrown instanceof Error || !status) throw thrown;
		return new Response(null, { status });
	}
}

let addresses = 0;

class Browser {
	readonly jar = new Map<string, string>();
	readonly address = `203.0.113.${(addresses++ % 250) + 1}`;

	private keep(name: string, value: string): void {
		if (value) this.jar.set(name, value);
		else this.jar.delete(name);
	}

	async call({
		path,
		method = 'GET',
		params = {},
		operation,
		body,
		contentType,
		routeId = path,
		requestedWith = 'fetch',
	}: Call): Promise<Response> {
		const headers = new Headers({ origin: ORIGIN });
		if (requestedWith) headers.set('x-requested-with', requestedWith);
		if (this.jar.size > 0) headers.set('cookie', [...this.jar].map(([name, value]) => `${name}=${value}`).join('; '));
		if (body !== undefined) headers.set('content-type', contentType ?? 'application/json');
		const url = new URL(path, ORIGIN);
		const event = {
			url,
			params,
			request: new Request(url, { method, headers, body }),
			route: { id: routeId },
			locals: {},
			cookies: {
				get: (name: string) => (this.jar.has(name) ? decodeURIComponent(this.jar.get(name) ?? '') : undefined),
				getAll: () => [...this.jar].map(([name, value]) => ({ name, value })),
				set: (name: string, value: string) => this.keep(name, encodeURIComponent(value)),
				delete: (name: string) => this.keep(name, ''),
			},
			getClientAddress: () => this.address,
			setHeaders: () => {},
			tracing: { enabled: false },
			isDataRequest: false,
			isSubRequest: false,
		} as unknown as RequestEvent;
		const response = await withRequestStore({ event, state: {} }, async () =>
			handle({ event, resolve: async (reached) => (operation ? answer(operation, reached) : new Response('public')) }),
		);
		for (const cookie of response.headers.getSetCookie()) {
			const [pair] = cookie.split(';');
			const separator = pair.indexOf('=');
			this.keep(pair.slice(0, separator), pair.slice(separator + 1));
		}
		return response;
	}

	auth(path: string, body: unknown = {}): Promise<Response> {
		return this.call({ path: `/api/auth${path}`, method: 'POST', body: JSON.stringify(body) });
	}
}

const whoAmI: Operation = (event: { locals: App.Locals }) =>
	event.locals.user ? { id: event.locals.user.id } : new Response(null, { status: 401 });

const readAccount: Call = { path: '/api/account/data', operation: accountData.GET };
const readPost = (id: string): Call => ({
	path: `/api/blog/posts/${id}`,
	params: { id },
	operation: blogPost.GET,
});
const renamePost = (id: string): Call => ({
	...readPost(id),
	method: 'PATCH',
	operation: blogPost.PATCH,
	body: JSON.stringify({ slug: `renamed-${id.slice(-6)}` }),
});
const readGrants = (id: string): Call => ({
	path: `/api/admin/users/${id}/grants`,
	params: { id },
	operation: userGrants.GET,
});
const banUser = (userId: string): Call => ({
	path: '/admin/users',
	method: 'POST',
	operation: adminUsers.actions.ban as Operation,
	body: new URLSearchParams({ userId }).toString(),
	contentType: 'application/x-www-form-urlencoded',
});

const ADMIN = 'usr_boundary_admin';

async function openSession(id: string): Promise<Browser> {
	const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => (byte % 36).toString(36)).join('');
	await db.insert(session).values({
		id: `ses_${token}`,
		userId: id,
		token,
		expiresAt: new Date(Date.now() + 86_400_000),
		createdAt: new Date(Date.now() - 1_000),
	});
	const signature = await makeSignature(token, process.env.BETTER_AUTH_SECRET ?? '');
	const browser = new Browser();
	browser.jar.set('better-auth.session_token', encodeURIComponent(`${token}.${signature}`));
	expect((await browser.call(readAccount)).status).toBe(200);
	expect(browser.jar.has(SESSION_CACHE)).toBe(true);
	return browser;
}

async function signIn(id: string): Promise<Browser> {
	await db
		.insert(user)
		.values({ id, email: `${id}@boundary.test`, name: id, emailVerified: true })
		.onConflictDoNothing();
	return openSession(id);
}

const newId = () => `usr_${crypto.randomUUID()}`;

async function giveAuthorGrant(userId: string, revokedAt: Date | null = null): Promise<void> {
	await db.insert(grant).values({
		id: `grn_${crypto.randomUUID()}`,
		userId,
		kind: 'blog-author',
		grantedBy: ADMIN,
		...(revokedAt ? { revokedAt, revokedBy: ADMIN, revokedByAttribution: 'known' as const } : {}),
	});
}

async function writePost(authorId: string): Promise<string> {
	const id = `pst_${crypto.randomUUID()}`;
	await db.insert(post).values({ id, slug: id.replace('_', '-'), authorId });
	return id;
}

const isBanned = async (id: string) =>
	(await db.select({ banned: user.banned }).from(user).where(eq(user.id, id)))[0]?.banned === true;

beforeAll(async () => {
	await db
		.insert(user)
		.values({ id: ADMIN, email: 'admin@boundary.test', name: 'Admin', emailVerified: true })
		.onConflictDoNothing();
});

beforeEach(() => {
	store.entries.clear();
	store.redisDown = false;
	store.databaseDown = false;
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('role and ownership matrix through the request pipeline', () => {
	it.each([
		['no session', async () => new Browser(), 401, 401, 401, 401],
		['a member', () => signIn(newId()), 200, 403, 403, 403],
		['an author whose grant was revoked', 'revoked', 200, 403, 403, 403],
		['another author', 'granted', 200, 404, 404, 403],
		['the author of the post', 'owner', 200, 200, 200, 403],
		['an administrator', () => signIn(ADMIN), 200, 200, 200, 200],
	] as const)('%s', async (_who, caller, account, read, rename, admin) => {
		const owner = newId();
		await signIn(owner);
		await giveAuthorGrant(owner);
		const written = await writePost(owner);

		let browser: Browser;
		if (caller === 'owner') browser = await openSession(owner);
		else if (typeof caller === 'function') browser = await caller();
		else {
			const id = newId();
			browser = await signIn(id);
			await giveAuthorGrant(id, caller === 'revoked' ? new Date() : null);
		}

		expect((await browser.call(readAccount)).status).toBe(account);
		expect((await browser.call(readPost(written))).status).toBe(read);
		expect((await browser.call(renamePost(written))).status).toBe(rename);
		expect((await browser.call(readGrants(owner))).status).toBe(admin);
		const [stored] = await db.select({ slug: post.slug }).from(post).where(eq(post.id, written));
		expect(stored.slug.startsWith('renamed-')).toBe(rename === 200);
	});

	it('a grant revoked in the database is refused on the next request of the same session', async () => {
		const id = newId();
		const author = await signIn(id);
		await giveAuthorGrant(id);
		const written = await writePost(id);
		expect((await author.call(readPost(written))).status).toBe(200);
		await db
			.update(grant)
			.set({ revokedAt: new Date(), revokedBy: ADMIN, revokedByAttribution: 'known' })
			.where(eq(grant.userId, id));
		expect((await author.call(readPost(written))).status).toBe(403);
	});
});

const secureAccount = (userId: string) =>
	onFactorChanged({ userId, userEmail: `${userId}@boundary.test`, action: '2fa.disabled', revokeSiblings: true });

describe('a write to an API route', () => {
	const write = (path: string, requestedWith: string | null): Call => ({
		path,
		routeId: '/api/blog/posts/[id]',
		method: 'PATCH',
		operation: () => new Response('reached'),
		body: '{}',
		requestedWith,
	});

	it.each([
		'/api/blog/posts/1',
		'/%61pi/blog/posts/1',
		'/ap%69/blog/posts/1',
	])('at %s needs the request header, however the address is spelled', async (path) => {
		const refused = await new Browser().call(write(path, null));
		expect(refused.status).toBe(403);
		expect(await refused.json()).toMatchObject({ error: { code: 'csrf_failed' } });
		expect((await new Browser().call(write(path, 'fetch'))).status).toBe(200);
	});

	it('is never stored by a shared cache, however the address is spelled', async () => {
		const response = await new Browser().call({ path: '/%61pi/blog/posts/1', routeId: '/api/blog/posts/[id]' });
		expect(response.headers.get('cache-control')).toBe('no-store, private');
	});
});

describe('a revoked session', () => {
	it.each([
		['while Redis answers', false, false, false],
		['when Redis fails after the revocation', false, true, false],
		['when Redis failed during the revocation and still fails', true, true, false],
		['when Redis failed during the revocation and has recovered', true, false, false],
		['when neither Redis nor the database answers', false, true, true],
	])('is refused %s', async (_when, downAtRevocation, redisDown, databaseDown) => {
		const id = newId();
		const stolen = await signIn(id);
		await giveAuthorGrant(id);
		const written = await writePost(id);

		store.redisDown = downAtRevocation;
		await secureAccount(id);
		store.redisDown = redisDown;
		store.databaseDown = databaseDown;

		expect((await stolen.call(readAccount)).status).toBe(401);
		expect((await stolen.call(renamePost(written))).status).toBe(401);
		expect(await (await stolen.call({ path: '/' })).text()).toBe('public');
	});

	it.each([false, true])('of an administrator cannot ban anyone (Redis down: %s)', async (redisDown) => {
		const target = newId();
		await signIn(target);
		const stolen = await signIn(ADMIN);
		await secureAccount(ADMIN);
		store.redisDown = redisDown;
		expect((await stolen.call(banUser(target))).status).toBe(303);
		expect(await isBanned(target)).toBe(false);
	});

	it.each([false, true])('of a banned account is refused at once (Redis down: %s)', async (redisDown) => {
		const target = newId();
		const banned = await signIn(target);
		const admin = await signIn(ADMIN);
		store.redisDown = redisDown;
		expect((await admin.call(banUser(target))).status).toBe(200);
		expect(await isBanned(target)).toBe(true);
		expect((await banned.call(readAccount)).status).toBe(401);
	});

	it.each([
		['/two-factor/enable', { method: 'totp' }],
		['/update-user', { name: 'Taken over' }],
	])('cannot use the sign-in service at %s', async (path, body) => {
		const id = newId();
		const stolen = await signIn(id);
		await secureAccount(id);
		expect((await stolen.auth(path, body)).status).toBe(401);
		const [stored] = await db.select({ name: user.name }).from(user).where(eq(user.id, id));
		expect(stored.name).toBe(id);
	});
});

describe('a session nobody revoked', () => {
	it('keeps working while Redis is down, for one added statement per request, and stops adding it after recovery', async () => {
		const id = newId();
		const browser = await signIn(id);
		const statements = async () => {
			const before = store.statements;
			expect((await browser.call({ path: '/api/anything', operation: whoAmI })).status).toBe(200);
			return store.statements - before;
		};
		const letCookieCachesExpire = () => vi.setSystemTime(Date.now() + SESSION_COOKIE_MAX_AGE_MS + 1_000);
		vi.useFakeTimers({ toFake: ['Date'] });
		letCookieCachesExpire();
		await statements();
		const usual = await statements();
		store.redisDown = true;
		expect(await statements()).toBe(usual + 1);
		store.redisDown = false;
		expect(await statements()).toBe(usual + 1);
		letCookieCachesExpire();
		await statements();
		expect(await statements()).toBe(usual);
	});

	it('is refused only while neither store can confirm it, and needs no new sign-in afterwards', async () => {
		const browser = await signIn(newId());
		store.redisDown = true;
		store.databaseDown = true;
		expect((await browser.call(readAccount)).status).toBe(401);
		expect(await (await browser.call({ path: '/' })).text()).toBe('public');
		store.databaseDown = false;
		expect((await browser.call(readAccount)).status).toBe(200);
		store.redisDown = false;
		expect((await browser.call(readAccount)).status).toBe(200);
	});

	it('survives the revocation of its siblings', async () => {
		const id = newId();
		const acting = await signIn(id);
		const sibling = await openSession(id);
		const token = decodeURIComponent(acting.jar.get('better-auth.session_token') ?? '').split('.')[0];
		await onFactorChanged({
			userId: id,
			userEmail: `${id}@boundary.test`,
			action: '2fa.disabled',
			revokeSiblings: true,
			currentSessionToken: token,
		});
		for (const redisDown of [false, true]) {
			store.redisDown = redisDown;
			expect((await acting.call(readAccount)).status).toBe(200);
			expect((await sibling.call(readAccount)).status).toBe(401);
		}
	});
});
