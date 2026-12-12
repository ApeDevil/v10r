/**
 * VERCEL WEB ANALYTICS — the third-party anonymous pageview lane.
 *
 * Runs ALONGSIDE the first-party lanes, not instead of them, and is kept for one purpose: an
 * independent cross-check of the consented first-party count. It sits in Vercel's own pipeline, so
 * its numbers do not depend on our database writes, rate limiter or `waitUntil` deferral; when the
 * two diverge, the divergence is the signal. Both cover the same cohort, visitors who agreed to
 * analytics, and are compared by hand only like with like
 * (`docs/blueprint/analytics/measure-comparison.md`). Coverage: Vercel's script is blocked more
 * often than a first-party request, and it keeps a visitor for 24 hours only, so it answers nothing
 * longitudinal and holds nothing an access or erasure request could be answered from.
 *
 * ## Consent
 *
 * Gated at the same tier as first-party client telemetry, and gated at BOTH
 * ends. Nothing is injected until consent is granted, so a visitor who never
 * accepts never fetches the script at all; and `beforeSend` re-reads the flag on
 * every event, so a mid-session withdrawal stops collection without a reload
 * (the script cannot be unloaded once injected — dropping at `beforeSend` is
 * the only mechanism that actually stops the beacon).
 *
 * Vercel Web Analytics sets no cookies and writes nothing to localStorage, but
 * its script has the browser send page URLs and coarse geo to a third party:
 * terminal access under TDDDG §25 / ePrivacy Art 5(3) (EDPB 2/2023 ¶33), which
 * the consent banner's `analytics` tier covers.
 *
 * ## Route exclusions
 *
 * `beforeSend` runs the SAME `isExcludedPath` policy as the first-party lanes.
 * Vercel's is an anonymous lane too, so `/admin`, `/account` and `/showcases/desk` are
 * barred from it for the same reason — in every locale.
 */

import { type BeforeSendEvent, inject, pageview } from '@vercel/analytics';
import { browser, dev } from '$app/env';
import { page } from '$app/state';
import { isExcludedPath } from './collect-policy';

/**
 * Inject once. The script tag is guarded either way, but the layout effect that drives
 * this can re-run, and a second injection would count the current page again.
 *
 * Built on the framework-agnostic entry. `@vercel/analytics/sveltekit` (2.0.x) subscribes to
 * `$app/stores`, which SvelteKit 3 removed, so pageviews are reported here instead: the page
 * in view when the script is injected, then each client navigation (`trackVercelPageview`).
 */
let injected = false;
let consentGranted = false;

/**
 * Drop anything the anonymous lane may not carry.
 *
 * Returning `null` suppresses the beacon entirely. `event.url` is an absolute
 * URL string; a parse failure is treated as a reason to drop rather than a
 * reason to guess.
 */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
	if (!consentGranted) return null;
	try {
		if (isExcludedPath(new URL(event.url).pathname)) return null;
	} catch {
		return null;
	}
	return event;
}

/**
 * Point collection at the visitor's current consent tier.
 *
 * Idempotent and safe to call from an effect on every change. Call it with the
 * same `analytics`-tier boolean that drives first-party telemetry, so the two
 * lanes can never disagree about what a visitor agreed to.
 */
export function setVercelAnalyticsConsent(granted: boolean): void {
	consentGranted = granted;
	if (!granted || injected || !browser) return;

	// Dev is deliberately inert. The production script and its beacons are
	// same-origin paths that only exist on a Vercel deployment (`/_vercel/
	// insights/*`, or the v2 build-seeded path) — locally they 404. The
	// `development` mode swaps in a cross-origin debug script from
	// va.vercel-scripts.com, which our CSP does not allow-list and which would
	// need an entry added to `script-src` before it could load at all. Verify
	// this lane on production after a ship — v10r has no preview deployments.
	if (dev) return;

	injected = true;
	// What the SvelteKit entry passed besides our options: the build-seeded script path and
	// client config Vercel provides at build time, and manual pageviews, which the router owns.
	inject(
		{
			mode: 'production',
			beforeSend,
			basePath: import.meta.env.VITE_VERCEL_OBSERVABILITY_BASEPATH,
			disableAutoTrack: true,
			framework: 'sveltekit',
		},
		import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG,
	);
	trackVercelPageview();
}

/**
 * Report the page in view. Call it after each client navigation; before consent, and in
 * dev, it does nothing. A route-less page (an error for an unmatched URL) is not reported,
 * as the SvelteKit entry never reported one.
 */
export function trackVercelPageview(): void {
	if (!injected || !page.route.id) return;
	pageview({ route: page.route.id, path: page.url.pathname });
}
