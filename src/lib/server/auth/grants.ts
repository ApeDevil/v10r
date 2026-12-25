/**
 * Capability grants — server-side mutations and queries.
 *
 * Source of truth: auth.grant table. Per-request cache is event.locals.grants
 * (populated by the populateGrants hook). On grant/revoke we hard-delete all
 * the user's sessions so the next request is unauthenticated → next sign-in
 * picks up fresh grants via populateGrants.
 *
 * Audit: every grant/revoke writes one admin.audit_log row via recordAuditEvent. The right, its
 * audit row and the session deletion commit or roll back together.
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { recordAuditEvent } from '#lib/server/admin/audit.ts';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { session } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';

/** Extend the enum in src/lib/server/db/schema/auth/grant.ts before adding a new value here. */
export type GrantKind = 'blog-author';

export const GRANT_KINDS: readonly GrantKind[] = ['blog-author'];

/** List the active grant kinds for a user. Used by populateGrants on every authenticated request. */
export async function listActiveGrantKinds(userId: string): Promise<GrantKind[]> {
	const rows = await db
		.select({ kind: grant.kind })
		.from(grant)
		.where(and(eq(grant.userId, userId), isNull(grant.revokedAt)));
	return rows.map((r) => r.kind);
}

interface GrantActor {
	id: string;
	email: string;
}

interface GrantParams {
	userId: string;
	kind: GrantKind;
	actor: GrantActor;
	ipAddress?: string | null;
}

/**
 * Grant a capability to a user. If an active grant exists, it stays as it is (idempotent) and is
 * locked until this commits, so a concurrent revocation cannot overtake it. Otherwise a NEW
 * grant row is written: a revoked grant is history (who granted it, who revoked it) and is never
 * rewritten — re-granting is a new act by a new grantor.
 * Force-revokes the user's sessions so the new grant takes effect on the next sign-in.
 */
export async function grantCapability(params: GrantParams, handle: DbHandle = db): Promise<void> {
	const { userId, kind, actor, ipAddress } = params;

	await handle.transaction(async (tx) => {
		await tx
			.insert(grant)
			.values({ id: createId.grant(), userId, kind, grantedBy: actor.id })
			.onConflictDoUpdate({
				target: [grant.userId, grant.kind],
				targetWhere: isNull(grant.revokedAt),
				set: { kind },
			});

		await recordAuditEvent(
			{
				actorId: actor.id,
				actorEmail: actor.email,
				action: `grant.${kind}.grant`,
				targetType: 'auth.user',
				targetId: userId,
				ipAddress: ipAddress ?? undefined,
			},
			tx,
		);

		await tx.delete(session).where(eq(session.userId, userId));
	});
}

interface RevokeParams {
	userId: string;
	kind: GrantKind;
	actor: GrantActor;
	ipAddress?: string | null;
}

/**
 * Revoke an active grant for a user. No-op if no active grant exists.
 * Force-revokes the user's sessions so the revoke takes immediate effect.
 */
export async function revokeCapability(params: RevokeParams): Promise<void> {
	const { userId, kind, actor, ipAddress } = params;

	await db.transaction(async (tx) => {
		const revoked = await tx
			.update(grant)
			.set({ revokedAt: new Date(), revokedBy: actor.id, revokedByAttribution: 'known' })
			.where(and(eq(grant.userId, userId), eq(grant.kind, kind), isNull(grant.revokedAt)))
			.returning({ id: grant.id });

		if (revoked.length === 0) return;

		await recordAuditEvent(
			{
				actorId: actor.id,
				actorEmail: actor.email,
				action: `grant.${kind}.revoke`,
				targetType: 'auth.user',
				targetId: userId,
				ipAddress: ipAddress ?? undefined,
			},
			tx,
		);

		await tx.delete(session).where(eq(session.userId, userId));
	});
}

export async function hasGrant(userId: string, kind: GrantKind): Promise<boolean> {
	const rows = await db
		.select({ id: grant.id })
		.from(grant)
		.where(and(eq(grant.userId, userId), eq(grant.kind, kind), isNull(grant.revokedAt)))
		.limit(1);
	return rows.length > 0;
}

/** List all users with an active grant of the given kind (admin "list authors"). */
export async function listGrantedUsers(kind: GrantKind) {
	return db
		.select({
			id: grant.id,
			userId: grant.userId,
			grantedAt: grant.grantedAt,
			grantedBy: grant.grantedBy,
			notifiedAt: grant.notifiedAt,
		})
		.from(grant)
		.where(and(eq(grant.kind, kind), isNull(grant.revokedAt)))
		.orderBy(grant.grantedAt);
}

export async function listGrantsForUser(userId: string) {
	return db.select().from(grant).where(eq(grant.userId, userId)).orderBy(grant.grantedAt);
}

/**
 * Grant kinds the user has not been told about yet — the "you now have X access" Toast.
 *
 * Read-only on purpose: the desk layout load calls it, and loads run speculatively
 * (`data-sveltekit-preload-data="hover"` fires one on a mere link hover). Marking the
 * notification seen is a separate, client-initiated step — `acknowledgeGrantNotifications`
 * — taken only after the Toast was actually shown.
 */
export async function listPendingGrantNotifications(userId: string): Promise<GrantKind[]> {
	const rows = await db
		.select({ kind: grant.kind })
		.from(grant)
		.where(and(eq(grant.userId, userId), isNull(grant.revokedAt), isNull(grant.notifiedAt)));
	return rows.map((r) => r.kind);
}

/**
 * Mark the given grant kinds' notifications as seen. Idempotent: the `notifiedAt IS NULL`
 * filter makes a repeat — or an acknowledgement of a kind that is already seen, revoked
 * or never granted — a no-op. Scoped to the kinds the client actually showed, so a grant
 * that lands after the page loaded is not silently suppressed.
 *
 * Returns the kinds this call newly acknowledged.
 */
export async function acknowledgeGrantNotifications(userId: string, kinds: readonly GrantKind[]): Promise<GrantKind[]> {
	if (kinds.length === 0) return [];
	const rows = await db
		.update(grant)
		.set({ notifiedAt: new Date() })
		.where(
			and(eq(grant.userId, userId), inArray(grant.kind, [...kinds]), isNull(grant.revokedAt), isNull(grant.notifiedAt)),
		)
		.returning({ kind: grant.kind });
	return rows.map((r) => r.kind);
}
