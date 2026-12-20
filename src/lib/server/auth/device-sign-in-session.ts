import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import * as z from 'zod';

export function deviceSignInSessions() {
	return {
		id: 'device-sign-in',
		endpoints: {
			issueDeviceSignInSession: createAuthEndpoint.serverOnly(
				{ method: 'POST', body: z.object({ userId: z.string().min(1) }) },
				async (ctx) => {
					const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
					if (!user) throw new APIError('NOT_FOUND', { message: 'account_missing' });
					const session = await ctx.context.internalAdapter.createSession(user.id);
					await setSessionCookie(ctx, { session, user });
					return ctx.json({ sessionId: session.id });
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
