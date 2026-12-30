import type { BetterAuthPlugin, Session, User } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import * as z from 'zod';
import type { UnusedAccountRecoveryCode } from './account-recovery-codes';

export interface RecoveredSession {
	user: Pick<User, 'id' | 'email'>;
	session: Pick<Session, 'id' | 'token'>;
	ip: string | null;
}

export interface AccountRecovery {
	find(entered: string): Promise<UnusedAccountRecoveryCode | null>;
	spend(codeDigest: string): Promise<boolean>;
	/** Runs once the code is spent and before the browser gets its session; a failure withholds the session. */
	secure(recovered: RecoveredSession): Promise<void>;
}

const refused = () => new APIError('UNAUTHORIZED', { message: 'recovery_code_refused', code: 'RECOVERY_CODE_REFUSED' });

export function accountRecoverySessions(recovery: AccountRecovery) {
	return {
		id: 'account-recovery',
		endpoints: {
			issueAccountRecoverySession: createAuthEndpoint.serverOnly(
				{ method: 'POST', body: z.object({ code: z.string() }) },
				async (ctx) => {
					const unused = await recovery.find(ctx.body.code);
					const user = unused && (await ctx.context.internalAdapter.findUserById(unused.userId));
					if (!unused || !user) throw refused();
					const session = await ctx.context.internalAdapter.createSession(user.id);
					let secured = false;
					try {
						if (!(await recovery.spend(unused.codeDigest))) throw refused();
						await recovery.secure({ user, session, ip: ctx.headers?.get('x-client-ip') ?? null });
						secured = true;
					} finally {
						if (!secured) await ctx.context.internalAdapter.deleteSession(session.token);
					}
					await setSessionCookie(ctx, { session, user });
					return ctx.json({ sessionId: session.id });
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
