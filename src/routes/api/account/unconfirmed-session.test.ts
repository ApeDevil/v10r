import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionStanding } from '#lib/server/auth/revocation.ts';

process.env.ENCRYPTION_KEY = 'fa'.repeat(32);

const answer = vi.hoisted(() => ({ standing: 'live' as SessionStanding }));

vi.mock('$app/env', () => ({ dev: false, building: false, browser: false, version: 'test' }));
vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));
vi.mock('../../../request-authentication.server.ts', () => ({
	readRequestSession: async () => ({
		user: { id: 'usr_holder', banned: false },
		session: { token: 'token', createdAt: new Date() },
	}),
}));
vi.mock('#lib/server/auth/revocation.ts', async (original) => ({
	...(await original<object>()),
	readSessionStanding: async () => answer.standing,
}));

const { with_request_store: withRequestStore } = (await import('@sveltejs/kit/internal/server' as string)) as {
	with_request_store(store: { event: RequestEvent; state: object }, run: () => Promise<Response>): Promise<Response>;
};
const { handle } = await import('../../../hooks.server');

async function whoReachesTheRoute(): Promise<App.Locals['user']> {
	const url = new URL('https://www.v10r.test/api/account/data');
	const cookie = `better-auth.session_token=${'a'.repeat(32)}.${encodeURIComponent(`${'A'.repeat(43)}=`)}`;
	const event = {
		url,
		params: {},
		request: new Request(url, { headers: { cookie } }),
		route: { id: '/api/account/data' },
		locals: {},
		cookies: { get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} },
		getClientAddress: () => '203.0.113.9',
		setHeaders: () => {},
		tracing: { enabled: false },
		isDataRequest: false,
		isSubRequest: false,
	} as unknown as RequestEvent;
	let reached: App.Locals['user'] | undefined;
	await withRequestStore({ event, state: {} }, async () =>
		handle({
			event,
			resolve: async ({ locals }) => {
				reached = locals.user;
				return new Response();
			},
		}),
	);
	if (reached === undefined) throw new Error('the route was not reached');
	return reached;
}

describe('a session that was read from its cookie', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('reaches the route with its user while it is live', async () => {
		answer.standing = 'live';
		expect((await whoReachesTheRoute())?.id).toBe('usr_holder');
	});

	it.each(['revoked', 'unconfirmed'] as const)('reaches the route without a user when it is %s', async (standing) => {
		answer.standing = standing;
		expect(await whoReachesTheRoute()).toBeNull();
	});
});
