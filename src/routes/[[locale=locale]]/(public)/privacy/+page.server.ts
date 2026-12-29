import { render } from 'svelte/server';
import { CONSENT_COOKIE, CONSENT_MAX_AGE, SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { LEGAL_PAGE_HEADERS, siteOperator } from '#lib/server/legal/index.ts';
import { retentionDays } from '#lib/server/retention/index.ts';
import PolicyDe from './_policy/PolicyDe.svelte';
import PolicyEn from './_policy/PolicyEn.svelte';
import PolicyRu from './_policy/PolicyRu.svelte';
import type { PolicyFacts } from './_policy/policy-facts.ts';
import type { PageServerLoad } from './$types';

const POLICIES: Partial<Record<string, typeof PolicyEn>> = { de: PolicyDe, ru: PolicyRu };

/**
 * DATENSCHUTZERKLÄRUNG — the privacy policy of v10r.dev (GDPR Art. 13/14).
 *
 * The binding legal page, as distinct from `/showcases/privacy`, which is the
 * privacy *pattern* and renders template values. The controller comes from the
 * site-operator record shared with /impressum; every storage period comes from the
 * retention schedule the cleanup jobs enforce, so the policy cannot promise a window
 * the code does not keep.
 *
 * The text is drawn here, so a visitor's browser gets the one version it shows and no script for
 * the other two.
 *
 * A file in every language, like /impressum: the routing table sends its `X-Robots-Tag`.
 */
export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders(LEGAL_PAGE_HEADERS);

	const facts: PolicyFacts = {
		operator: siteOperator,
		cookieNames: {
			consent: CONSENT_COOKIE,
			consentDays: Math.round(CONSENT_MAX_AGE / 86_400),
			session: SESSION_COOKIE,
		},
		retention: {
			events: retentionDays('analytics-events'),
			userEvents: retentionDays('analytics-user-events'),
			consent: retentionDays('consent-events'),
			pageRequestCounts: retentionDays('page-request-counts'),
			botHits: retentionDays('bot-hits'),
			aiTurnBodies: retentionDays('ai-turn-bodies'),
			aiTurns: retentionDays('ai-turns'),
		},
	};
	return { policyHtml: render(POLICIES[locals.locale] ?? PolicyEn, { props: facts }).body };
};
