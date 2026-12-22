import { baseLocale, type Locale } from '#lib/i18n/index.ts';

/** The web app manifest in a page's language, as `app.html` links it: a prerendered file per language. */
export function webAppManifestHref(locale: Locale): string {
	return locale === baseLocale ? '/manifest.webmanifest' : `/${locale}/manifest.webmanifest`;
}
