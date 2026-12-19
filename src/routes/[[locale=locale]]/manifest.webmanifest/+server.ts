import { baseLocale, isLocale, locales } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { EntryGenerator, RequestHandler } from './$types';

/**
 * Web app manifest, one file per language (`/manifest.webmanifest`, `/de/…`, `/ru/…`): each page
 * links the manifest of its own language from `app.html` (`webAppManifestHref`), so no request
 * runs a function and no cookie decides the language.
 *
 * id/start_url stay locale-invariant: one install identity per origin.
 */
export const prerender = true;

export const entries: EntryGenerator = () =>
	locales.map((locale) => ({ locale: locale === baseLocale ? undefined : locale }));

export const GET: RequestHandler = ({ params }) => {
	const locale = params.locale && isLocale(params.locale) ? params.locale : baseLocale;

	const manifest = {
		id: '/',
		name: m.pwa_manifest_name({}, { locale }),
		short_name: m.pwa_manifest_short_name({}, { locale }),
		description: m.pwa_manifest_description({}, { locale }),
		start_url: '/',
		scope: '/',
		display: 'standalone',
		// Safari ignores display_override (falls back to display) — safe everywhere.
		display_override: ['standalone', 'browser'],
		lang: locale,
		// --color-bg (light) resolved to sRGB; manifest colors are install-time
		// snapshots — live status-bar tinting comes from the theme-color metas.
		background_color: '#cfd9e1',
		theme_color: '#cfd9e1',
		icons: [
			{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
			{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
			{ src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
			{ src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
		],
	};

	return new Response(JSON.stringify(manifest), {
		headers: { 'Content-Type': 'application/manifest+json' },
	});
};
