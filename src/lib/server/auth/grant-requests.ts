/**
 * Self-service grant requests — server-side mutations and queries.
 *
 * Users post a request via /api/grant-requests; admins approve/deny
 * from /admin/access/requests. Approval cascades to grantCapability().
 * A decision, the right it creates and their audit rows commit or roll back together.
 *
 * A pending request older than 14 days has lapsed. It can no longer be approved, denied or
 * cancelled, whether or not the daily expireOldRequests() job has recorded it as `expired` yet.
 */
import { and, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm';
import { recordAuditEvent } from '#lib/server/admin/audit.ts';
import { createId } from '#lib/server/db/id.ts';
import { db } from '#lib/server/db/index.ts';
import { user as userTable } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grantRequest } from '#lib/server/db/schema/auth/grant-request.ts';
import { type GrantKind, grantCapability } from './grants';

export const REQUEST_EXPIRY_DAYS = 14;

const oldestOpenAt = (now: Date) => new Date(now.getTime() - REQUEST_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

const isOpen = (now: Date) => and(eq(grantRequest.status, 'pending'), gte(grantRequest.requestedAt, oldestOpenAt(now)));

const hasLapsed = (now: Date) =>
	and(eq(grantRequest.status, 'pending'), lt(grantRequest.requestedAt, oldestOpenAt(now)));

/** Nobody resolved a lapsed request and it was not denied: status `expired`, attribution `system`. */
async function recordExpiry(lapsed: SQL | undefined, now: Date): Promise<number> {
	const expired = await db
		.update(grantRequest)
		.set({ status: 'expired', resolvedAt: now, resolvedBy: null, resolvedByAttribution: 'system' })
		.where(lapsed)
		.returning({ id: grantRequest.id });
	return expired.length;
}

interface CreateRequestParams {
	userId: string;
	kind: GrantKind;
	message?: string | null;
}

export class GrantRequestPendingError extends Error {
	readonly code = 'grant_request_pending' as const;
	constructor() {
		super('A pending request already exists for this user and kind');
	}
}

export async function createGrantRequest(params: CreateRequestParams, now = new Date()): Promise<{ id: string }> {
	const { userId, kind, message } = params;

	await recordExpiry(and(eq(grantRequest.userId, userId), eq(grantRequest.kind, kind), hasLapsed(now)), now);

	try {
		const [inserted] = await db
			.insert(grantRequest)
			.values({
				id: createId.grantRequest(),
				userId,
				kind,
				message: message ?? null,
				status: 'pending',
			})
			.returning({ id: grantRequest.id });

		return { id: inserted.id };
	} catch (err) {
		if (isPgUniqueViolation(err, 'auth_grant_request_pending_uniq')) {
			throw new GrantRequestPendingError();
		}
		throw err;
	}
}

/**
 * Detect a Postgres unique-violation (SQLSTATE 23505) on a specific constraint.
 * Drizzle wraps the original `pg` error; the SQLSTATE + constraint name live on
 * the `cause` chain, not on the top-level message. Walks up to two cause levels
 * so it survives the wrap.
 */
function isPgUniqueViolation(err: unknown, constraintName: string): boolean {
	const codes: string[] = [];
	const names: string[] = [];
	let cur: unknown = err;
	for (let i = 0; i < 3 && cur && typeof cur === 'object'; i++) {
		const o = cur as {
			code?: string;
			constraint?: string;
			constraint_name?: string;
			message?: string;
			cause?: unknown;
		};
		if (o.code) codes.push(o.code);
		if (o.constraint) names.push(o.constraint);
		if (o.constraint_name) names.push(o.constraint_name);
		if (o.message?.includes(constraintName)) names.push(constraintName);
		cur = o.cause;
	}
	return codes.includes('23505') && names.includes(constraintName);
}

export async function getMyPendingRequest(userId: string, kind: GrantKind, now = new Date()) {
	const rows = await db
		.select()
		.from(grantRequest)
		.where(and(eq(grantRequest.userId, userId), eq(grantRequest.kind, kind), isOpen(now)))
		.limit(1);
	return rows[0] ?? null;
}

export async function listMyRequests(userId: string) {
	return db
		.select()
		.from(grantRequest)
		.where(eq(grantRequest.userId, userId))
		.orderBy(desc(grantRequest.requestedAt))
		.limit(50);
}

export async function cancelMyPendingRequest(userId: string, kind: GrantKind, now = new Date()): Promise<boolean> {
	const updated = await db
		.delete(grantRequest)
		.where(and(eq(grantRequest.userId, userId), eq(grantRequest.kind, kind), isOpen(now)))
		.returning({ id: grantRequest.id });
	return updated.length > 0;
}

interface AdminActor {
	id: string;
	email: string;
}

export async function listPendingRequests(now = new Date()) {
	return db
		.select({
			id: grantRequest.id,
			userId: grantRequest.userId,
			userEmail: userTable.email,
			userName: userTable.name,
			kind: grantRequest.kind,
			message: grantRequest.message,
			requestedAt: grantRequest.requestedAt,
		})
		.from(grantRequest)
		.innerJoin(userTable, eq(grantRequest.userId, userTable.id))
		.where(isOpen(now))
		.orderBy(grantRequest.requestedAt);
}

interface ResolveParams {
	requestId: string;
	actor: AdminActor;
	ipAddress?: string | null;
}

export async function approveRequest(params: ResolveParams, now = new Date()): Promise<void> {
	const { requestId, actor, ipAddress } = params;

	await db.transaction(async (tx) => {
		const rows = await tx
			.update(grantRequest)
			.set({ status: 'approved', resolvedAt: now, resolvedBy: actor.id, resolvedByAttribution: 'known' })
			.where(and(eq(grantRequest.id, requestId), isOpen(now)))
			.returning({ userId: grantRequest.userId, kind: grantRequest.kind });

		const req = rows[0];
		if (!req) {
			throw new Error('Request not found or already resolved');
		}

		await grantCapability({ userId: req.userId, kind: req.kind, actor, ipAddress }, tx);

		await recordAuditEvent(
			{
				actorId: actor.id,
				actorEmail: actor.email,
				action: `grant_request.${req.kind}.approve`,
				targetType: 'auth.grant_request',
				targetId: requestId,
				ipAddress: ipAddress ?? undefined,
			},
			tx,
		);
	});
}

export async function denyRequest(params: ResolveParams & { reason?: string }, now = new Date()): Promise<void> {
	const { requestId, actor, ipAddress, reason } = params;

	await db.transaction(async (tx) => {
		const rows = await tx
			.update(grantRequest)
			.set({ status: 'denied', resolvedAt: now, resolvedBy: actor.id, resolvedByAttribution: 'known' })
			.where(and(eq(grantRequest.id, requestId), isOpen(now)))
			.returning({ userId: grantRequest.userId, kind: grantRequest.kind });

		const req = rows[0];
		if (!req) {
			throw new Error('Request not found or already resolved');
		}

		await recordAuditEvent(
			{
				actorId: actor.id,
				actorEmail: actor.email,
				action: `grant_request.${req.kind}.deny`,
				targetType: 'auth.grant_request',
				targetId: requestId,
				detail: reason ? { reason } : undefined,
				ipAddress: ipAddress ?? undefined,
			},
			tx,
		);
	});
}

export async function expireOldRequests(now = new Date()): Promise<number> {
	return recordExpiry(hasLapsed(now), now);
}

export async function countPendingRequests(now = new Date()): Promise<number> {
	const rows = await db.select({ count: sql<number>`count(*)::int` }).from(grantRequest).where(isOpen(now));
	return rows[0]?.count ?? 0;
}
