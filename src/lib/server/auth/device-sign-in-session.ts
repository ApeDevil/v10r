import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import * as z from 'zod';
import type { Redeemable } from './device-sign-in';

export interface DeviceSignInRedemption {
	find(browserSecret: string): Promise<Redeemable>;
	redeem(requestId: string, userId: string, issuedSessionId: string): Promise<boolean>;
}

export function deviceSignInSessions(redemption: DeviceSignInRedemption) {
	return {
		id: 'device-sign-in',
		endpoints: {
			issueDeviceSignInSession: createAuthEndpoint.serverOnly(
				{ method: 'POST', body: z.object({ browserSecret: z.string() }) },
				async (ctx) => {
					const redeemable = await redemption.find(ctx.body.browserSecret);
					if (!redeemable.ok) throw new APIError('GONE', { message: 'request_unavailable' });
					const user = await ctx.context.internalAdapter.findUserById(redeemable.userId);
					if (!user) throw new APIError('NOT_FOUND', { message: 'account_missing' });
					const session = await ctx.context.internalAdapter.createSession(user.id);
					let redeemed = false;
					try {
						redeemed = await redemption.redeem(redeemable.requestId, user.id, session.id);
					} finally {
						if (!redeemed) await ctx.context.internalAdapter.deleteSession(session.token);
					}
					if (!redeemed) throw new APIError('GONE', { message: 'request_unavailable' });
					await setSessionCookie(ctx, { session, user });
					return ctx.json({ sessionId: session.id, account: { name: user.name, email: user.email } });
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
