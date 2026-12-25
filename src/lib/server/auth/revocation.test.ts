import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The revocation epoch exists to close the `cookieCache` window: deleting
 * session rows is invisible to `getSession()` for up to SESSION_COOKIE_MAX_AGE.
 * These tests pin the decision logic, especially the spared-token carve-out —
 * without it, `revokeSiblings` would sign out the device that just secured the
 * account.
 */

const store = new Map<string, string>();
/** Set to make every Redis call fail, as an Upstash over its quota does. */
const outage = { active: false };
const row = { exists: true, readable: true, reads: 0 };

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('./config', () => ({ SESSION_EXPIRES_IN: 604800, SESSION_COOKIE_MAX_AGE: 300 }));
vi.mock('#lib/server/db/index.ts', () => {
	const query = {
		from: () => query,
		innerJoin: () => query,
		where: () => query,
		limit: async () => {
			row.reads++;
			if (!row.readable) throw new Error('synthetic database outage');
			return row.exists ? [{ id: 'ses_1' }] : [];
		},
	};
	return { db: { select: () => query } };
});
vi.mock('#lib/server/cache/index.ts', () => ({
	redis: {
		get: async (k: string) => {
			if (outage.active) throw new Error('ERR max requests limit exceeded');
			return store.get(k) ?? null;
		},
		set: async (k: string, v: string) => {
			if (outage.active) throw new Error('ERR max requests limit exceeded');
			store.set(k, v);
		},
		del: async (k: string) => void store.delete(k),
	},
}));

let clearRevocation: typeof import('./revocation').clearRevocation;
let stampRevocation: typeof import('./revocation').stampRevocation;
let readSessionStanding: typeof import('./revocation').readSessionStanding;
let withoutSessionCache: typeof import('./revocation').withoutSessionCache;

const standing = (userId: string, createdAt: Date | null, token: string) =>
	readSessionStanding({ userId, createdAt, token });

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

beforeEach(async () => {
	store.clear();
	outage.active = false;
	Object.assign(row, { exists: true, readable: true, reads: 0 });
	vi.resetModules();
	({ clearRevocation, stampRevocation, readSessionStanding, withoutSessionCache } = await import('./revocation'));
});

describe('revocation epoch', () => {
	it('treats a session as live when no epoch exists', async () => {
		expect(await standing('u1', new Date(), 'tok')).toBe('live');
	});

	it('revokes sessions created before the epoch', async () => {
		const old = new Date(Date.now() - 60_000);
		await stampRevocation('u1');
		expect(await standing('u1', old, 'tok')).toBe('revoked');
	});

	it('leaves sessions created after the epoch alone', async () => {
		await stampRevocation('u1');
		const fresh = new Date(Date.now() + 60_000);
		expect(await standing('u1', fresh, 'tok')).toBe('live');
	});

	// The carve-out that makes revokeSiblings survivable for the acting device.
	it('spares the kept token even though it predates the epoch', async () => {
		const old = new Date(Date.now() - 60_000);
		await stampRevocation('u1', 'keep-me');
		expect(await standing('u1', old, 'keep-me')).toBe('live');
		expect(await standing('u1', old, 'other-device')).toBe('revoked');
	});

	it('stores a token hash, never the raw token', async () => {
		await stampRevocation('u1', 'super-secret-token');
		const raw = store.get('authepoch:u1') ?? '';
		expect(raw).not.toContain('super-secret-token');
		expect(raw).toContain(hash('super-secret-token'));
	});

	it('scopes epochs per user', async () => {
		const old = new Date(Date.now() - 60_000);
		await stampRevocation('u1');
		expect(await standing('u2', old, 'tok')).toBe('live');
	});

	it('resolves an unknown creation time to revoked', async () => {
		await stampRevocation('u1');
		expect(await standing('u1', null, 'tok')).toBe('revoked');
	});

	it('clearRevocation lets the user back in (unban path)', async () => {
		const old = new Date(Date.now() - 60_000);
		await stampRevocation('u1');
		expect(await standing('u1', old, 'tok')).toBe('revoked');
		await clearRevocation('u1');
		expect(await standing('u1', old, 'tok')).toBe('live');
	});

	// Read on every signed-in request: an outage logs one line per minute per instance, not one per
	// request.
	it('logs a failing epoch read once, however many requests hit it', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		outage.active = true;
		for (let i = 0; i < 200; i++) expect(await standing('u1', new Date(), 'tok')).toBe('live');
		expect(errors).toHaveBeenCalledTimes(1);
		errors.mockRestore();
	});

	it('costs no row read while the epoch answers', async () => {
		await standing('u1', new Date(), 'tok');
		await stampRevocation('u1');
		await standing('u1', new Date(0), 'tok');
		expect(row.reads).toBe(0);
	});
});

describe('when the epoch cannot answer', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it.each([
		['the row is there', { exists: true }, 'live'],
		['the row is gone', { exists: false }, 'revoked'],
		['the row cannot be read', { readable: false }, 'unconfirmed'],
	])('and %s, the session is judged by its row', async (_case, state, expected) => {
		Object.assign(row, state);
		outage.active = true;
		expect(await standing('u1', new Date(), 'tok')).toBe(expected);
	});

	it('does not trust a malformed epoch', async () => {
		row.exists = false;
		store.set('authepoch:u1', 'not-a-time|');
		expect(await standing('u1', new Date(), 'tok')).toBe('revoked');
	});

	it.each(['a failed read', 'a failed write'])('reads rows for one cookie cache lifetime after %s', async (failure) => {
		vi.useFakeTimers();
		outage.active = true;
		if (failure === 'a failed read') await standing('u1', new Date(), 'tok');
		else await stampRevocation('u1');
		outage.active = false;
		row.reads = 0;
		row.exists = false;
		vi.advanceTimersByTime(299_000);
		expect(await standing('u1', new Date(), 'tok')).toBe('revoked');
		expect(row.reads).toBe(1);
		vi.advanceTimersByTime(301_000);
		expect(await standing('u1', new Date(), 'tok')).toBe('live');
		expect(row.reads).toBe(1);
	});
});

describe('withoutSessionCache', () => {
	it.each([
		['better-auth.session_token=a.b; better-auth.session_data=x', 'better-auth.session_token=a.b'],
		['__Secure-better-auth.session_data.0=x; __Secure-better-auth.session_data.1=y; theme=dark', 'theme=dark'],
		[
			'better-auth.session_data_other=x; my-better-auth.session_data=y',
			'better-auth.session_data_other=x; my-better-auth.session_data=y',
		],
		['better-auth.session_data=x', ''],
	])('%s', (sent, kept) => {
		expect(withoutSessionCache(sent)).toBe(kept);
	});
});
