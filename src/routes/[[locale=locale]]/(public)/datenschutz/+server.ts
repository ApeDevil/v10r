import { redirect } from '@sveltejs/kit';
import { baseLocale, locales } from '#lib/i18n/index.ts';
import type { EntryGenerator, RequestHandler } from './$types';

/**
 * The privacy policy shipped at /datenschutz for a few hours on 2026-11-07 before it
 * moved to /privacy, in line with the site's English paths. Links shared in that
 * window keep working; the locale prefix is kept. Prerendered in every language, so the
 * routing table answers the redirect and no function runs.
 */
export const prerender = true;

export const entries: EntryGenerator = () =>
	locales.map((locale) => ({ locale: locale === baseLocale ? undefined : locale }));

export const GET: RequestHandler = ({ url }) => {
	redirect(308, url.pathname.replace(/\/datenschutz\/?$/, '/privacy'));
};
