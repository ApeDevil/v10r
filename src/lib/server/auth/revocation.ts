/**
 * SESSION REVOCATION EPOCH — makes "kill their sessions" take effect now.
 *
 * `session.cookieCache` (enabled, 300s) means `getSession()` answers from a
 * signed cookie payload without touching Postgres. That is the right call for
 * throughput, but it has a sharp edge: deleting session ROWS — which is what
 * `factor-changes.ts` does on `revokeSiblings`, and what banning does — is
 * invisible for up to five minutes. The one operation whose entire purpose is
 * "revoke access immediately" was the one the cache silently deferred.
 *
 * So revocation gets its own out-of-band signal, on the same principle as
 * step-up freshness (see `./step-up.ts`): security state that must not ride the
 * cookie cache lives in Redis and is read directly.
 *
 * `authepoch:<userId>` stores `<epochMs>|<sha256(keepToken)>`. Any session
 * created before the epoch is revoked — EXCEPT the one whose token hashes to
 * the keep-hash. That exception is load-bearing: `revokeSiblings` deliberately
 * spares the acting device, so a plain "everything older than now is dead"
 * epoch would log out the very person who just secured their account.
 *
 * TTL is SESSION_EXPIRES_IN, so keys expire once no session could predate them.
 *
 * The session row is the authority; the epoch only spares a request from reading it. Whenever
 * the epoch cannot answer, the row is read instead, and a session neither store confirms is
 * not honoured. An epoch written during an outage is lost, so an instance that saw Redis fail
 * keeps reading the row until every cookie cache from that time has expired.
 *
 * Must never import the Better Auth instance — `auth/index.ts` imports this
 * module via its hooks (same cycle constraint as step-up.ts).
 */

import { createHash } from 'node:crypto';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { redis } from '#lib/server/cache/index.ts';
import { db } from '#lib/server/db/index.ts';
import { session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';
import { SESSION_COOKIE_MAX_AGE, SESSION_EXPIRES_IN } from './config';

/** Epoch ms until which a missing epoch proves nothing on this instance. */
let epochsIncompleteUntil = 0;

function noteRedisFailure(): void {
	epochsIncompleteUntil = Date.now() + SESSION_COOKIE_MAX_AGE * 1000;
}

const key = (userId: string) => `authepoch:${userId}`;

/** Token hashes are stored, never raw tokens — this value sits in Redis. */
function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/**
 * Mark every session for this user, other than `keepToken`, as revoked from now.
 *
 * ALWAYS call this alongside the row delete, never instead of it: the rows are
 * the source of truth, this is only what closes the cookie-cache window.
 */
export async function stampRevocation(userId: string, keepToken?: string | null): Promise<void> {
	if (!redis) {
		if (dev) console.warn('[revocation] Redis unavailable — revocation epoch not recorded');
		return;
	}
	const value = `${Date.now()}|${keepToken ? hashToken(keepToken) : ''}`;
	try {
		await redis.set(key(userId), value, { ex: SESSION_EXPIRES_IN });
	} catch (err) {
		// The row delete already happened and stands. This instance reads the rows from
		// now on; one that never saw Redis fail honours the cookie cache until it expires.
		noteRedisFailure();
		console.error(`[revocation] epoch not recorded, Redis unavailable ${describeFailure(err)}`);
	}
}

/** Clear the epoch — used on unban, so the user can sign in cleanly again. */
export async function clearRevocation(userId: string): Promise<void> {
	if (!redis) return;
	try {
		await redis.del(key(userId));
	} catch (err) {
		console.error(`[revocation] epoch not cleared, Redis unavailable ${describeFailure(err)}`);
	}
}

export type SessionStanding = 'live' | 'revoked' | 'unconfirmed';

export interface PresentedSession {
	userId: string;
	createdAt: Date | string | number | null | undefined;
	token: string;
}

type EpochVerdict = 'revoked' | 'not-revoked' | 'unknown';

async function readEpochVerdict({ userId, createdAt, token }: PresentedSession): Promise<EpochVerdict> {
	if (!redis) return 'unknown';

	let raw: string | null;
	try {
		raw = await redis.get<string>(key(userId));
	} catch (err) {
		noteRedisFailure();
		// Read on every signed-in request: an outage would otherwise log once per request.
		logRepeatedFailure('auth:revocation:read', () => `[revocation] epoch read failed ${describeFailure(err)}`);
		return 'unknown';
	}

	if (raw) {
		const [epochStr, keepHash = ''] = String(raw).split('|');
		const epoch = Number(epochStr);
		if (!Number.isFinite(epoch)) return 'unknown';

		const spared = keepHash !== '' && hashToken(token) === keepHash;
		const created = createdAt ? new Date(createdAt).getTime() : Number.NaN;
		// Unknown creation time is treated as revoked: the epoch only exists because
		// someone asked for these sessions to die, so ambiguity resolves to denial.
		if (!spared && !(created >= epoch)) return 'revoked';
	}
	return Date.now() < epochsIncompleteUntil ? 'unknown' : 'not-revoked';
}

async function readRowStanding({ userId, token }: PresentedSession): Promise<SessionStanding> {
	try {
		const rows = await db
			.select({ id: session.id })
			.from(session)
			.innerJoin(user, eq(user.id, session.userId))
			.where(
				and(
					eq(session.token, token),
					eq(session.userId, userId),
					gt(session.expiresAt, new Date()),
					or(isNull(user.banned), eq(user.banned, false)),
				),
			)
			.limit(1);
		return rows.length > 0 ? 'live' : 'revoked';
	} catch (err) {
		logRepeatedFailure('auth:revocation:row', () => `[revocation] session row read failed ${describeFailure(err)}`);
		return 'unconfirmed';
	}
}

/** Whether this session may still act. Only `live` may: the caller treats every other answer as signed out. */
export async function readSessionStanding(presented: PresentedSession): Promise<SessionStanding> {
	const verdict = await readEpochVerdict(presented);
	if (verdict === 'revoked') return 'revoked';
	if (verdict === 'not-revoked') return 'live';
	return readRowStanding(presented);
}

/** The `Cookie` header without Better Auth's cached session, whole or split into numbered parts. */
export function withoutSessionCache(cookieHeader: string): string {
	return cookieHeader
		.split(';')
		.map((pair) => pair.trim())
		.filter((pair) => !/^(?:__Secure-|__Host-)?better-auth\.session_data(?:\.\d+)?=/.test(pair))
		.join('; ');
}
