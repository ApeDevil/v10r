import { redirect } from '@sveltejs/kit';
import { formatDate, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { accountRecoveryCodeSummary } from '#lib/server/auth/account-recovery-codes.ts';
import { passkeysEnabled } from '#lib/server/auth/index.ts';
import { waysBesidesEmail } from '#lib/server/auth/ways-in.ts';
import { countPasskeys, isPlaceholderAddress, listLinkedProviders } from '#lib/server/db/user/index.ts';
import { SIGN_IN_PROVIDERS, signInProviderName } from '#lib/sign-in-providers.ts';
import { isAuthorizationResumePath, sanitizeInternalPath } from '#lib/utils/safe-path.ts';
import { waysInCopy } from '../../account/security/ways-in-copy.ts';
import { accountRecoveryCopy } from '../account-recovery-copy.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store, private' });
	const { user, locale } = locals;
	if (!user) redirect(303, localizeHref('/auth/login'));

	const wanted = sanitizeInternalPath(url.searchParams.get('returnTo')) ?? '/account/overview';
	const returnTo = isAuthorizationResumePath(wanted) ? wanted : localizeHref(wanted);
	if (!isPlaceholderAddress(user.email)) redirect(303, returnTo);

	const [providers, passkeys, codes] = await Promise.all([
		listLinkedProviders(user.id),
		countPasskeys(user.id),
		accountRecoveryCodeSummary(user.id),
	]);
	const provider = signInProviderName(providers[0]?.provider ?? '');
	const { addPasskey, passkeyFailed, expired } = accountRecoveryCopy(locale);

	return {
		title: m.auth_keep_access_title({}, { locale }),
		returnTo,
		passkeysEnabled,
		hasPasskey: passkeys > 0,
		linkedProviders: SIGN_IN_PROVIDERS.map(({ id }) => id).filter((id) =>
			providers.some((held) => held.provider === id),
		),
		askedFrom: `/auth/keep-access?${new URLSearchParams({ returnTo: wanted })}`,
		recoveryCodesLeft: codes.left,
		recoveryCodesCreatedOn: codes.createdAt ? formatDate(codes.createdAt, locale) : '',
		secondWayIn: waysBesidesEmail({ passkeys, providers: providers.length, recoveryCodesLeft: codes.left }) > 1,
		waysInCopy: waysInCopy(locale, false),
		copy: {
			title: m.auth_keep_access_title({}, { locale }),
			body: m.auth_keep_access_body({ provider }, { locale }),
			choose: m.auth_keep_access_choose({}, { locale }),
			passkey: m.auth_keep_access_passkey({}, { locale }),
			codes: m.auth_keep_access_codes({}, { locale }),
			done: m.auth_keep_access_done({ provider }, { locale }),
			proceed: m.auth_keep_access_continue({}, { locale }),
			later: m.auth_keep_access_later({}, { locale }),
			addPasskey,
			passkeyFailed,
			expired,
		},
	};
};
