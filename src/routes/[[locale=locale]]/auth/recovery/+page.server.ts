import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { localizeHref } from '#lib/i18n/index.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { accountRecoveryCodeSummary } from '#lib/server/auth/account-recovery-codes.ts';
import { ACCOUNT_RECOVERY_LIMIT } from '#lib/server/auth/config.ts';
import { auth, passkeysEnabled } from '#lib/server/auth/index.ts';
import { forwardSetCookies } from '#lib/server/auth/session.adapter.ts';
import { wayInChangeStanding } from '#lib/server/auth/ways-in.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { shownIdentity } from '#lib/server/shown-address.ts';
import { accountRecoveryCopy } from '../account-recovery-copy.ts';
import type { Actions, PageServerLoad } from './$types';

const limiter = createLimiter('rl:auth:recovery', ACCOUNT_RECOVERY_LIMIT.max, ACCOUNT_RECOVERY_LIMIT.window, {
	onTimeout: 'closed',
});

const PROVIDER_ERRORS_NEEDING_A_LINK = new Set(['account_not_linked']);

function providerProblem(error: string | null): 'not-linked' | 'failed' | null {
	if (!error) return null;
	return PROVIDER_ERRORS_NEEDING_A_LINK.has(error) ? 'not-linked' : 'failed';
}

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store, private' });
	const { user, session } = locals;
	const mayAddPasskey = !!user && !!session && (await wayInChangeStanding(user.id, session.id)) === 'allowed';
	return {
		title: 'Account recovery',
		copy: accountRecoveryCopy(locals.locale),
		providerProblem: providerProblem(url.searchParams.get('error')),
		recovered: mayAddPasskey
			? {
					email: shownIdentity(user),
					codesLeft: (await accountRecoveryCodeSummary(user.id)).left,
				}
			: null,
		passkeysEnabled,
		signInHref: localizeHref('/auth/login'),
		securityHref: localizeHref('/account/security'),
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { success } = await limiter.limit(ipLimitKey(getClientIp(event)));
		if (!success) return fail(429, { problem: 'too-many' as const });

		const command = await readCommandFields(event.request, ['code']);
		if (!command.ok) return fail(400, { problem: 'refused' as const });
		try {
			const issued = await auth.api.issueAccountRecoverySession({
				body: { code: command.fields.code },
				headers: event.request.headers,
				returnHeaders: true,
			});
			forwardSetCookies(issued.headers, event.cookies);
		} catch (error) {
			if (!(error instanceof APIError)) throw error;
			return fail(400, { problem: 'refused' as const });
		}
		redirect(303, localizeHref('/auth/recovery'));
	},
};
