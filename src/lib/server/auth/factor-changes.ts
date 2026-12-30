/**
 * FACTOR CHANGES — one chokepoint for the side effects of every passkey /
 * TOTP mutation: audit trail, sibling-session revocation, security notice.
 *
 * Called from the Better Auth after-hook (auth/index.ts), which is the only
 * path a factor mutation can take — client-direct authClient calls included.
 *
 * The audit write is the one leg that must land; revocation and notice each
 * degrade independently (logged, never thrown) so an outage of either cannot
 * block a security event from being recorded.
 *
 * Must never import the Better Auth instance (cycle: auth/index.ts → here).
 */
import { and, eq, ne } from 'drizzle-orm';
import { recordAuditEvent } from '#lib/server/admin/audit.ts';
import { db } from '#lib/server/db/index.ts';
import { session } from '#lib/server/db/schema/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import type { NotificationMessageKey } from '#lib/server/notifications/index.ts';
import { stampRevocation } from './revocation';

export type FactorChangeAction =
	| 'passkey.added'
	| 'passkey.removed'
	| 'passkey.renamed'
	| '2fa.enabled'
	| '2fa.disabled'
	| '2fa.backup_codes_regenerated'
	| 'recovery_codes.created'
	| 'recovery_code.used'
	| 'provider.linked'
	| 'provider.unlinked';

const NOTICE_KEYS: Partial<Record<FactorChangeAction, NotificationMessageKey>> = {
	'passkey.added': 'notif_security_passkey_added',
	'passkey.removed': 'notif_security_passkey_removed',
	'2fa.enabled': 'notif_security_2fa_enabled',
	'2fa.disabled': 'notif_security_2fa_disabled',
	'recovery_codes.created': 'notif_security_recovery_codes_created',
	'recovery_code.used': 'notif_security_recovery_code_used',
	'provider.linked': 'notif_security_provider_linked',
	'provider.unlinked': 'notif_security_provider_unlinked',
};

interface FactorChangeParams {
	userId: string;
	userEmail: string;
	action: FactorChangeAction;
	detail?: Record<string, unknown>;
	ip?: string | null;
	/** Hard-delete the user's OTHER sessions (current one survives). */
	revokeSiblings?: boolean;
	/** Token of the session performing the change — kept alive on revocation. */
	currentSessionToken?: string | null;
}

export async function onFactorChanged(params: FactorChangeParams): Promise<void> {
	const { userId, userEmail, action, detail, ip, revokeSiblings, currentSessionToken } = params;

	await recordAuditEvent({
		actorId: userId,
		actorEmail: userEmail,
		action,
		targetType: 'auth.user',
		targetId: userId,
		detail,
		ipAddress: ip ?? undefined,
	});

	if (revokeSiblings) {
		try {
			await db
				.delete(session)
				.where(
					currentSessionToken
						? and(eq(session.userId, userId), ne(session.token, currentSessionToken))
						: eq(session.userId, userId),
				);
			// Deleting the rows is not enough on its own: `session.cookieCache`
			// answers getSession() from a signed cookie for up to 5 minutes, so a
			// revoked device stays authenticated across exactly the window this
			// call exists to close. The epoch is what makes it immediate; the
			// current token is spared so the acting device survives.
			await stampRevocation(userId, currentSessionToken);
		} catch (err) {
			console.error('[factor-changes] sibling session revocation failed:', describeFailure(err));
		}
	}

	const messageKey = NOTICE_KEYS[action];
	if (messageKey) {
		try {
			const { sendNotification } = await import('#lib/server/notifications/index.ts');
			await sendNotification({ userId, type: 'security', messageKey });
		} catch (err) {
			console.error('[factor-changes] security notice failed:', describeFailure(err));
		}
	}
}
