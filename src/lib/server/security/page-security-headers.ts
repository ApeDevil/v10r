/**
 * The security headers every page leaves with, in one place because two things send them.
 *
 * A rendered page gets them from the `securityHeaders` hook. A page the CDN serves as a file runs
 * no hook (#lib/server/http/static-delivery.ts), so the deployment's routing table carries the
 * same set for it (`scripts/build/static-delivery-routes.ts`). A file's Content-Security-Policy
 * is the `<meta>` SvelteKit writes into it; `frame-ancestors` cannot live in a `<meta>`, which is
 * what `X-Frame-Options` covers here.
 */
import { HSTS_MAX_AGE } from './config.ts';

export const PAGE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
	'X-Frame-Options': 'DENY',
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
	'Strict-Transport-Security': `max-age=${HSTS_MAX_AGE}; includeSubDomains; preload`,
	// Cross-origin isolation (Spectre-class). same-origin-allow-popups keeps redirect/popup
	// OAuth flows working. COEP is intentionally NOT set (would require a CORP audit of
	// R2 / Carto / font origins). CORP same-site blocks cross-site resource hot-linking.
	'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
	'Cross-Origin-Resource-Policy': 'same-site',
	'X-DNS-Prefetch-Control': 'off',
};
