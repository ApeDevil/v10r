import { DEVICE_SIGN_IN_APPROVAL_PATH } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { isSessionFreshlyAuthenticated } from '#lib/server/auth/step-up.ts';
import { isAdmin } from '#lib/server/http/guards.ts';
import { shownAddress } from '#lib/server/shown-address.ts';
import { deviceSignInApprovalCopy } from '../device-sign-in-copy.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store, private' });
	const admin = isAdmin(locals.user);
	const needsVerification = admin && !!locals.session && !(await isSessionFreshlyAuthenticated(locals.session.id));
	return {
		title: 'Approve sign-in',
		copy: deviceSignInApprovalCopy(locals.locale),
		account: locals.user ? { name: locals.user.name, email: shownAddress(locals.user.email) } : null,
		needsVerification,
		twoFactorEnabled: !!locals.user?.twoFactorEnabled,
		signInHref: `${localizeHref('/auth/login')}?returnTo=${encodeURIComponent(DEVICE_SIGN_IN_APPROVAL_PATH)}`,
		sessionsHref: localizeHref('/account/security'),
	};
};
