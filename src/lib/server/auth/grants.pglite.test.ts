import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { grantRequest } from '#lib/server/db/schema/auth/grant-request.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

/**
 * The capability-grant lifecycle, against real Postgres.
 *
 * This is an authorization state machine — request → approve/deny/expire → grant →
 * revoke → re-grant — and every transition is a `WHERE status = 'pending'` guarded
 * UPDATE whose correctness is the SQL, not the TypeScript. Six properties are only
 * observable here:
 *
 *  1. **One pending request per (user, kind)**, enforced by a partial unique index. The
 *     code catches SQLSTATE 23505 on that specific constraint name — if the index or the
 *     name changes, the catch silently stops matching and a duplicate request 500s.
 *  2. **Resolution is single-shot.** Approve and deny both filter on `status = 'pending'`,
 *     so a double-approve must throw rather than re-run `grantCapability`.
 *  3. **Granting and revoking hard-delete the user's sessions**, which is what makes a
 *     capability change take effect rather than sit behind a live session.
 *  4. **The grant notification is read and acknowledged separately.** The /desk layout
 *     load reads it and may run speculatively (hover preload), so reading must not mark
 *     it seen; acknowledging is a `notified_at IS NULL` guarded UPDATE, hence idempotent.
 *  5. **A decision, its right, its audit rows and the session deletion are one commit.** A
 *     trigger refuses each write in turn, and nothing of the change may remain.
 *  6. **Expiry holds at the decision.** The clock is passed in, so the boundary is exact and the
 *     answer is the same on either side of the cleanup.
 */
let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const grants = await import('./grants');
const requests = await import('./grant-requests');
const { db } = await import('#lib/server/db/index.ts');

const USER = makeUser({ id: 'user-grantee' });
const OTHER = makeUser({ id: 'user-other' });
const ACTOR = { id: 'user-admin', email: 'admin@example.com' };

beforeEach(async () => {
	await db.delete(grantRequest);
	await db.delete(grant);
	await db.delete(session);
	await db.delete(user);
	await db.insert(user).values([USER, OTHER, makeUser({ id: ACTOR.id, email: ACTOR.email })]);
	await db.delete(adminAuditLog);
});

afterAll(async () => {
	await testClient?.close();
});

const openSession = (userId: string, token: string) =>
	db.insert(session).values({
		id: `ses_${token}`,
		userId,
		token,
		expiresAt: new Date(Date.now() + 3_600_000),
		createdAt: new Date(),
		updatedAt: new Date(),
	});

describe('grantCapability', () => {
	it('grants, and hard-deletes the user’s sessions so the grant takes effect', async () => {
		await openSession(USER.id, 'tok-a');
		await openSession(OTHER.id, 'tok-b');

		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });

		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(true);
		const remaining = await db.select().from(session);
		expect(remaining.map((s) => s.userId)).toEqual([OTHER.id]);
	});

	it('is idempotent — a second grant does not create a second row', async () => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });

		expect(await db.select().from(grant)).toHaveLength(1);
		expect(await grants.listActiveGrantKinds(USER.id)).toEqual(['blog-author']);
	});

	it('re-grants as a new grant row, keeping the revoked one as history', async () => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(false);

		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });

		const rows = await db.select().from(grant).orderBy(grant.grantedAt);
		expect(rows).toHaveLength(2);
		const [past, current] = rows;
		expect(past.revokedAt).not.toBeNull();
		expect(past.revokedBy).toBe(ACTOR.id);
		expect(past.revokedByAttribution).toBe('known');
		expect(current.revokedAt).toBeNull();
		expect(current.grantedBy).toBe(ACTOR.id);
		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(true);
	});

	it('scopes by user — granting one user does not grant another', async () => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		expect(await grants.hasGrant(OTHER.id, 'blog-author')).toBe(false);
		expect(await grants.listActiveGrantKinds(OTHER.id)).toEqual([]);
	});
});

describe('revokeCapability', () => {
	it('revokes an active grant and clears the user’s sessions', async () => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		await openSession(USER.id, 'tok-c');

		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });

		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(false);
		expect(await db.select().from(session)).toHaveLength(0);
	});

	it('is a no-op with no audit event when there is nothing active to revoke', async () => {
		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		expect(await db.select().from(adminAuditLog)).toEqual([]);
	});
});

describe('grant requests', () => {
	it('allows one pending request per (user, kind) and rejects the second', async () => {
		await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });

		await expect(requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' })).rejects.toBeInstanceOf(
			requests.GrantRequestPendingError,
		);
	});

	it('allows a NEW request once the previous one is resolved', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await requests.denyRequest({ requestId: id, actor: ACTOR });

		await expect(requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' })).resolves.toBeDefined();
	});

	it('approving cascades to a real grant', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });

		await requests.approveRequest({ requestId: id, actor: ACTOR });

		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(true);
		const [row] = await db.select().from(grantRequest).where(eq(grantRequest.id, id));
		expect(row.status).toBe('approved');
		expect(row.resolvedBy).toBe(ACTOR.id);
	});

	it('denying does NOT grant', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });

		await requests.denyRequest({ requestId: id, actor: ACTOR, reason: 'not yet' });

		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(false);
		const [row] = await db.select().from(grantRequest).where(eq(grantRequest.id, id));
		expect(row.status).toBe('denied');
	});

	it('resolution is single-shot — a second approve throws instead of re-granting', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await requests.approveRequest({ requestId: id, actor: ACTOR });

		await expect(requests.approveRequest({ requestId: id, actor: ACTOR })).rejects.toThrow(
			/not found or already resolved/,
		);
		await expect(requests.denyRequest({ requestId: id, actor: ACTOR })).rejects.toThrow(
			/not found or already resolved/,
		);
	});

	it('cancelMyPendingRequest is user-scoped — another user cannot cancel it', async () => {
		await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });

		expect(await requests.cancelMyPendingRequest(OTHER.id, 'blog-author')).toBe(false);
		expect(await requests.countPendingRequests()).toBe(1);

		expect(await requests.cancelMyPendingRequest(USER.id, 'blog-author')).toBe(true);
		expect(await requests.countPendingRequests()).toBe(0);
	});

	it('countPendingRequests and listPendingRequests see only pending rows', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await requests.createGrantRequest({ userId: OTHER.id, kind: 'blog-author' });
		expect(await requests.countPendingRequests()).toBe(2);

		await requests.approveRequest({ requestId: id, actor: ACTOR });

		expect(await requests.countPendingRequests()).toBe(1);
		expect((await requests.listPendingRequests()).map((r) => r.userId)).toEqual([OTHER.id]);
	});
});

describe('expireOldRequests', () => {
	const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

	it('expires only requests older than the expiry window, attributed to the system', async () => {
		const { id: old } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		const { id: fresh } = await requests.createGrantRequest({ userId: OTHER.id, kind: 'blog-author' });
		await db
			.update(grantRequest)
			.set({ requestedAt: daysAgo(requests.REQUEST_EXPIRY_DAYS + 1) })
			.where(eq(grantRequest.id, old));

		expect(await requests.expireOldRequests()).toBe(1);

		const [expired] = await db.select().from(grantRequest).where(eq(grantRequest.id, old));
		const [kept] = await db.select().from(grantRequest).where(eq(grantRequest.id, fresh));
		// An expiry is nobody's decision and not a denial.
		expect(expired.status).toBe('expired');
		expect(expired.resolvedBy).toBeNull();
		expect(expired.resolvedByAttribution).toBe('system');
		expect(kept.status).toBe('pending');
	});

	it('does not expire a request sitting exactly inside the window', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await db
			.update(grantRequest)
			.set({ requestedAt: daysAgo(requests.REQUEST_EXPIRY_DAYS - 1) })
			.where(eq(grantRequest.id, id));

		expect(await requests.expireOldRequests()).toBe(0);
	});

	it('never expires an already-resolved request', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await requests.approveRequest({ requestId: id, actor: ACTOR });
		await db
			.update(grantRequest)
			.set({ requestedAt: daysAgo(requests.REQUEST_EXPIRY_DAYS + 5) })
			.where(eq(grantRequest.id, id));

		expect(await requests.expireOldRequests()).toBe(0);
		const [row] = await db.select().from(grantRequest).where(eq(grantRequest.id, id));
		expect(row.status).toBe('approved');
	});
});

describe('expiry at the decision', () => {
	const REQUESTED_AT = new Date('2026-03-01T12:00:00.000Z');
	const LAST_OPEN_MOMENT = new Date(REQUESTED_AT.getTime() + requests.REQUEST_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
	const JUST_BEFORE = new Date(LAST_OPEN_MOMENT.getTime() - 1);
	const JUST_AFTER = new Date(LAST_OPEN_MOMENT.getTime() + 1);
	const REFUSED = 'Request not found or already resolved';

	async function requestAtFixedTime() {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		await db.update(grantRequest).set({ requestedAt: REQUESTED_AT }).where(eq(grantRequest.id, id));
		return id;
	}
	const decisions = {
		approve: (requestId: string, now: Date) => requests.approveRequest({ requestId, actor: ACTOR }, now),
		deny: (requestId: string, now: Date) => requests.denyRequest({ requestId, actor: ACTOR }, now),
	};
	const stored = async () => (await db.select().from(grantRequest))[0];
	const auditedActions = async () =>
		(await db.select().from(adminAuditLog).orderBy(adminAuditLog.id)).map(({ action }) => action);

	it.each([
		['approve', 'just before', JUST_BEFORE, 'approved'],
		['approve', 'exactly at', LAST_OPEN_MOMENT, 'approved'],
		['deny', 'just before', JUST_BEFORE, 'denied'],
		['deny', 'exactly at', LAST_OPEN_MOMENT, 'denied'],
	] as const)('%s succeeds %s 14 days, even right after the cleanup ran', async (decision, _when, now, status) => {
		const id = await requestAtFixedTime();
		expect(await requests.expireOldRequests(now)).toBe(0);

		await decisions[decision](id, now);

		expect(await stored()).toMatchObject({ status, resolvedAt: now, resolvedBy: ACTOR.id });
		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(decision === 'approve');
	});

	it.each([
		['approve', 'before'],
		['approve', 'after'],
		['deny', 'before'],
		['deny', 'after'],
	] as const)('%s is refused past 14 days %s the cleanup, with no right, audit row or sign-out', async (decision, order) => {
		await openSession(USER.id, 'tok-late');
		const id = await requestAtFixedTime();
		if (order === 'after') expect(await requests.expireOldRequests(JUST_AFTER)).toBe(1);
		const before = await stored();

		await expect(decisions[decision](id, JUST_AFTER)).rejects.toThrow(REFUSED);

		expect(await stored()).toEqual(before);
		expect(await db.select().from(grant)).toEqual([]);
		expect(await db.select().from(session)).toHaveLength(1);
		expect(await auditedActions()).toEqual([]);
		await requests.expireOldRequests(JUST_AFTER);
		expect(await stored()).toMatchObject({ status: 'expired', resolvedBy: null, resolvedByAttribution: 'system' });
	});

	it('the cleanup leaves a decision made in time alone, however late it runs', async () => {
		const id = await requestAtFixedTime();
		await decisions.approve(id, LAST_OPEN_MOMENT);

		expect(await requests.expireOldRequests(JUST_AFTER)).toBe(0);
		expect((await stored()).status).toBe('approved');
		expect(await auditedActions()).toEqual(['grant.blog-author.grant', 'grant_request.blog-author.approve']);
	});

	it('a lapsed request leaves the queue and cannot be cancelled before the cleanup runs', async () => {
		await requestAtFixedTime();
		expect(await requests.countPendingRequests(LAST_OPEN_MOMENT)).toBe(1);
		expect(await requests.listPendingRequests(LAST_OPEN_MOMENT)).toHaveLength(1);
		expect(await requests.getMyPendingRequest(USER.id, 'blog-author', LAST_OPEN_MOMENT)).not.toBeNull();

		expect(await requests.countPendingRequests(JUST_AFTER)).toBe(0);
		expect(await requests.listPendingRequests(JUST_AFTER)).toEqual([]);
		expect(await requests.getMyPendingRequest(USER.id, 'blog-author', JUST_AFTER)).toBeNull();
		expect(await requests.cancelMyPendingRequest(USER.id, 'blog-author', JUST_AFTER)).toBe(false);
		expect((await stored()).status).toBe('pending');
	});

	it('a new request replaces only the lapsed one of the same user, before the cleanup runs', async () => {
		const lapsed = await requestAtFixedTime();
		const { id: othersLapsed } = await requests.createGrantRequest({ userId: OTHER.id, kind: 'blog-author' });
		await db.update(grantRequest).set({ requestedAt: REQUESTED_AT }).where(eq(grantRequest.id, othersLapsed));
		const renew = (now: Date) => requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' }, now);

		await expect(renew(LAST_OPEN_MOMENT)).rejects.toBeInstanceOf(requests.GrantRequestPendingError);
		const { id: renewed } = await renew(JUST_AFTER);

		const statuses = Object.fromEntries((await db.select().from(grantRequest)).map((row) => [row.id, row.status]));
		expect(statuses).toEqual({ [lapsed]: 'expired', [othersLapsed]: 'pending', [renewed]: 'pending' });
	});
});

describe('grant notifications', () => {
	const grantBlogAuthor = (userId: string) => grants.grantCapability({ userId, kind: 'blog-author', actor: ACTOR });

	it('reading pending notifications does not consume them — a preloaded load leaves the Toast for the real visit', async () => {
		await grantBlogAuthor(USER.id);

		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual(['blog-author']);
		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual(['blog-author']);
		const [row] = await db.select().from(grant);
		expect(row.notifiedAt).toBeNull();
	});

	it('acknowledging marks the notification seen, and a second acknowledgement is a no-op', async () => {
		await grantBlogAuthor(USER.id);

		expect(await grants.acknowledgeGrantNotifications(USER.id, ['blog-author'])).toEqual(['blog-author']);
		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual([]);
		const [first] = await db.select().from(grant);
		expect(first.notifiedAt).toBeInstanceOf(Date);

		expect(await grants.acknowledgeGrantNotifications(USER.id, ['blog-author'])).toEqual([]);
		const [second] = await db.select().from(grant);
		expect(second.notifiedAt).toEqual(first.notifiedAt);
	});

	it('acknowledging with nothing pending — no grant, a revoked grant, or no kinds — is a no-op', async () => {
		expect(await grants.acknowledgeGrantNotifications(USER.id, ['blog-author'])).toEqual([]);
		expect(await grants.acknowledgeGrantNotifications(USER.id, [])).toEqual([]);

		await grantBlogAuthor(USER.id);
		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual([]);
		expect(await grants.acknowledgeGrantNotifications(USER.id, ['blog-author'])).toEqual([]);
		const [row] = await db.select().from(grant);
		expect(row.notifiedAt).toBeNull();
	});

	it('is user-scoped — acknowledging one user leaves another user’s notification pending', async () => {
		await grantBlogAuthor(USER.id);
		await grantBlogAuthor(OTHER.id);

		await grants.acknowledgeGrantNotifications(USER.id, ['blog-author']);
		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual([]);
		expect(await grants.listPendingGrantNotifications(OTHER.id)).toEqual(['blog-author']);
	});

	it('a re-grant after revocation notifies again', async () => {
		await grantBlogAuthor(USER.id);
		await grants.acknowledgeGrantNotifications(USER.id, ['blog-author']);
		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		await grantBlogAuthor(USER.id);

		expect(await grants.listPendingGrantNotifications(USER.id)).toEqual(['blog-author']);
	});
});

describe('one commit per permission change', () => {
	const REASON = 'private reason';
	const IP = '203.0.113.0';

	async function refuse(table: string, event: 'insert' | 'delete', condition = 'true') {
		await testClient.exec(`
			create or replace function public.refuse_write() returns trigger language plpgsql as $$ begin raise exception 'write refused'; end $$;
			create trigger refuse_write before ${event} on ${table} for each row when (${condition}) execute function public.refuse_write();`);
		return () => testClient.exec(`drop trigger refuse_write on ${table}`);
	}

	const everything = async () => ({
		requests: await db.select().from(grantRequest),
		grants: await db.select().from(grant),
		sessions: await db.select().from(session),
		audit: await db.select().from(adminAuditLog),
	});

	const auditActions = async () =>
		(await db.select().from(adminAuditLog).orderBy(adminAuditLog.id)).map(({ action }) => action);

	const RIGHT_REFUSED = ['the right', 'auth."grant"', 'insert', 'true'] as const;
	const SESSION_REFUSED = ['the session deletion', 'auth.session', 'delete', 'true'] as const;
	const auditRefused = (action: string) =>
		[`the ${action} audit row`, 'admin.audit_log', 'insert', `new.action = '${action}'`] as const;

	it.each([
		RIGHT_REFUSED,
		auditRefused('grant.blog-author.grant'),
		SESSION_REFUSED,
		auditRefused('grant_request.blog-author.approve'),
	])('an approval that loses %s leaves nothing behind and can be repeated', async (_what, table, event, condition) => {
		await openSession(USER.id, 'tok-approve');
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		const before = await everything();

		const restore = await refuse(table, event, condition);
		try {
			await expect(requests.approveRequest({ requestId: id, actor: ACTOR })).rejects.toThrow();
		} finally {
			await restore();
		}
		expect(await everything()).toEqual(before);

		await requests.approveRequest({ requestId: id, actor: ACTOR });
		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(true);
		expect(await db.select().from(session)).toEqual([]);
		expect(await auditActions()).toEqual(['grant.blog-author.grant', 'grant_request.blog-author.approve']);
	});

	it('a denial that loses its audit row stays pending and can be repeated', async () => {
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });
		const before = await everything();

		const restore = await refuse('admin.audit_log', 'insert');
		try {
			await expect(requests.denyRequest({ requestId: id, actor: ACTOR })).rejects.toThrow();
		} finally {
			await restore();
		}
		expect(await everything()).toEqual(before);

		await requests.denyRequest({ requestId: id, actor: ACTOR });
		expect(await auditActions()).toEqual(['grant_request.blog-author.deny']);
	});

	it.each([
		RIGHT_REFUSED,
		auditRefused('grant.blog-author.grant'),
		SESSION_REFUSED,
	])('a direct grant that loses %s leaves nothing behind', async (_what, table, event, condition) => {
		await openSession(USER.id, 'tok-grant');
		const before = await everything();

		const restore = await refuse(table, event, condition);
		try {
			await expect(grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR })).rejects.toThrow();
		} finally {
			await restore();
		}
		expect(await everything()).toEqual(before);
	});

	it.each([
		auditRefused('grant.blog-author.revoke'),
		SESSION_REFUSED,
	])('a revocation that loses %s keeps the right and can be repeated', async (_what, table, event, condition) => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		await openSession(USER.id, 'tok-revoke');
		const before = await everything();

		const restore = await refuse(table, event, condition);
		try {
			await expect(grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR })).rejects.toThrow();
		} finally {
			await restore();
		}
		expect(await everything()).toEqual(before);

		await grants.revokeCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		expect(await grants.hasGrant(USER.id, 'blog-author')).toBe(false);
		expect(await db.select().from(session)).toEqual([]);
	});

	it('approving a request of a user who already holds the right keeps the first grant', async () => {
		await grants.grantCapability({ userId: USER.id, kind: 'blog-author', actor: ACTOR });
		const [held] = await db.select().from(grant);
		const { id } = await requests.createGrantRequest({ userId: USER.id, kind: 'blog-author' });

		await requests.approveRequest({ requestId: id, actor: ACTOR });

		expect(await db.select().from(grant)).toEqual([held]);
		const [row] = await db.select().from(grantRequest);
		expect(row.status).toBe('approved');
	});

	it('the audit rows name the actor, the target and the given reason, never the request message', async () => {
		const first = await requests.createGrantRequest({
			userId: USER.id,
			kind: 'blog-author',
			message: 'private message',
		});
		await requests.denyRequest({ requestId: first.id, actor: ACTOR, reason: REASON, ipAddress: IP });
		const second = await requests.createGrantRequest({
			userId: USER.id,
			kind: 'blog-author',
			message: 'private message',
		});
		await requests.approveRequest({ requestId: second.id, actor: ACTOR, ipAddress: IP });

		const rows = await db.select().from(adminAuditLog).orderBy(adminAuditLog.id);
		const shared = { actorId: ACTOR.id, actorEmail: ACTOR.email, ipAddress: IP };
		expect(rows.map(({ id: _id, occurredAt: _occurredAt, ...row }) => row)).toEqual([
			{
				...shared,
				action: 'grant_request.blog-author.deny',
				targetType: 'auth.grant_request',
				targetId: first.id,
				detail: { reason: REASON },
			},
			{
				...shared,
				action: 'grant.blog-author.grant',
				targetType: 'auth.user',
				targetId: USER.id,
				detail: null,
			},
			{
				...shared,
				action: 'grant_request.blog-author.approve',
				targetType: 'auth.grant_request',
				targetId: second.id,
				detail: null,
			},
		]);
	});
});
