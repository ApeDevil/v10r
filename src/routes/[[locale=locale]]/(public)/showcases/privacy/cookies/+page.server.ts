import { CONSENT_COOKIE, CONSENT_MAX_AGE } from '#lib/server/analytics/config.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	return {
		consentCookieName: CONSENT_COOKIE,
		consentCookieDays: Math.round(CONSENT_MAX_AGE / 86_400),
	};
};
