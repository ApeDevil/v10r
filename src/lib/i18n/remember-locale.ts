/**
 * Remember the locale a page's address names, in the locale cookie.
 *
 * For a rendered page the i18n hook writes this cookie when the address's locale differs from it,
 * so later requests without a locale in their path (an API call, the manifest) resolve the same
 * way. A page the CDN served as a file ran no hook; the public layout calls this instead.
 * The rule is the hook's: a first visit on the base locale writes nothing.
 */
import { baseLocale, cookieMaxAge, cookieName } from '#lib/paraglide/runtime.js';
import { getCookie, setCookie } from '#lib/utils/cookies.ts';

export function rememberLocale(locale: string): void {
	const stored = getCookie(cookieName);
	if (stored === locale || (stored === undefined && locale === baseLocale)) return;
	setCookie(cookieName, locale, { maxAge: cookieMaxAge, sameSite: 'lax', secure: location.protocol === 'https:' });
}
