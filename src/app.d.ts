declare global {
	const PROVISIONING_STAGE: import('#lib/showcases/read-aloud/provisioning-release.ts').ProvisioningStage;
	const PERSISTENT_HOST_BUILD: boolean;

	namespace App {
		interface Error {
			message: string;
			code?: string;
			errorId?: string;
		}
		interface Locals {
			// No `role`: admin is the ADMIN_USER_ID env list, never a DB column.
			user:
				| (import('better-auth').User & {
						banned?: boolean | null;
						banReason?: string | null;
						twoFactorEnabled?: boolean | null;
				  })
				| null;
			session: import('better-auth').Session | null;
			style: import('#lib/styles/random/types.ts').ResolvedStyle;
			customPaletteColors?: { light: Record<string, string>; dark: Record<string, string> };
			customPaletteAccentOffset?: number;
			/** Analytics consent tier resolved from the v10r_consent cookie. Defaults to 'necessary'. */
			consentTier: import('#lib/server/analytics/consent.ts').ConsentTier;
			/** Admin user id this request is paired to via the debug-owner cookie. NULL when not paired. */
			debugOwnerId: string | null;
			/** Resolved locale for this request. URL > cookie > baseLocale, validated against ALLOWED_LOCALES. */
			locale: import('#lib/i18n/index.ts').Locale;
			/** Canonical client IP. Stamped in securityHeaders from event.getClientAddress(). NULL during prerender/build. */
			clientIp: string | null;
			/** The request id: minted once by requestTiming; every log line and downstream call of this request carries it. */
			requestId: string;
			/** Span recorder for this request. Stamped by requestTiming, the first handler, so it is always present; every layer records into it and Server-Timing renders it. */
			timing: import('#lib/server/http/request-timing.ts').RequestTiming;
			/** Latency budget for this request. Downstream work takes `child()` slices of it, never a fresh timeout. */
			deadline: import('#lib/server/http/deadline.ts').Deadline;
			/** Round-trip counter for this request. Stamped by queryCensus, so it covers auth's session lookup too. */
			queries: import('#lib/server/db/query-census.ts').QueryCensus;
			/** Active capability grants for the authenticated user. Empty array when signed out or no active grants. Populated by populateGrants hook. */
			grants: import('#lib/server/auth/grants.ts').GrantKind[];
			/** CSP form-action source the authorization page adds for its verified OAuth callback (`callback-destination.ts`). Unset elsewhere. */
			authorizationFormActionSource?: string | null;
		}
		interface PageData {
			style: import('#lib/styles/random/types.ts').ResolvedStyle;
			/** Per-page title fragment. Layout renders `${title} - ${BRAND_NAME}`. Omit on the homepage and the layout falls back to BRAND_NAME alone. */
			title?: string;
			showcaseHead?: import('#lib/showcases/head.ts').ShowcaseHead | null;
		}
		interface PageState {
			viewerOpen?: boolean;
			modelId?: string;
		}
	}
}

export {};
