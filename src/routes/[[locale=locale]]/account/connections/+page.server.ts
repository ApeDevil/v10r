import { fail, redirect } from '@sveltejs/kit';
import { formatDate, formatNumber, type Locale, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	listApplicationAuthorizations,
	revokeApplicationAuthorization,
} from '#lib/server/auth/application-authorizations.ts';
import type { ApplicationIdentity } from '#lib/server/auth/application-identity.ts';
import { siteUrl } from '#lib/server/auth/index.ts';
import {
	OFFLINE_ACCESS_SCOPE,
	PATTERN_READ_SERVICE,
	PROTECTED_MCP_SERVICES,
	type ProtectedMcpServiceId,
	patternReadSurfaceEnabled,
	serviceForResource,
} from '#lib/server/auth/protected-mcp-services.ts';
import { getMessagingLinks } from '#lib/server/db/notifications/queries.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { defaultAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { createLocalLimiter } from '#lib/server/http/rate-limit.ts';
import { readPatternReadAccountUsage } from '#lib/server/mcp/pattern-read/account-usage.ts';
import { PATTERN_READ_ALLOWANCE } from '#lib/server/mcp/pattern-read/pattern-read-allowance.ts';
import { MCP_PATTERNS_SURFACE } from '$app/env/private';
import type { Actions, PageServerLoad } from './$types';

const USAGE_READS_PER_ACCOUNT_PER_MINUTE = 6;

const patternReadEnabled = patternReadSurfaceEnabled(MCP_PATTERNS_SURFACE);
const usageLedger = patternReadEnabled ? defaultAllowanceLedger() : null;
const usageReads = createLocalLimiter(USAGE_READS_PER_ACCOUNT_PER_MINUTE, '1 m');

const REACH: Record<ProtectedMcpServiceId, typeof m.auth_authorize_scope_generic> = {
	'3d': m.auth_authorize_scope_mcp_3d,
	lab: m.auth_authorize_scope_generic,
	patterns: m.auth_authorize_scope_mcp_patterns,
};

function nameOf(identity: ApplicationIdentity, locale: Locale): string {
	if (identity.kind === 'verified-domain') return identity.recognizedAs ?? identity.declaredName ?? identity.domain;
	return identity.declaredName ?? m.auth_authorize_unnamed_application({}, { locale });
}

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	if (!locals.user) redirect(303, localizeHref('/auth/login?returnTo=/account/connections'));
	setHeaders({ 'Cache-Control': 'no-store, private' });
	const locale = locals.locale;
	const day = (date: Date) => formatDate(date, locale);

	const [applicationAuthorizations, messaging] = await Promise.all([
		listApplicationAuthorizations(locals.user.id),
		getMessagingLinks(locals.user.id),
	]);
	const authorizations = applicationAuthorizations.map((authorization) => {
		const fromResources = (authorization.resources ?? [])
			.map((resource) => serviceForResource(resource, siteUrl.origin))
			.filter((service) => service !== undefined);
		const services = PROTECTED_MCP_SERVICES.filter(
			(service) => authorization.scopes.includes(service.scope) || fromResources.includes(service),
		);
		const name = nameOf(authorization.identity, locale);
		return {
			id: authorization.id,
			name,
			verifiedDomain: authorization.identity.kind === 'verified-domain' ? authorization.identity.domain : null,
			services: services.map(({ id, name: service }) => ({ id, name: service, reach: REACH[id]({}, { locale }) })),
			staysConnected: authorization.scopes.includes(OFFLINE_ACCESS_SCOPE),
			authorizedOn: m.account_connections_authorized_on({ date: day(authorization.authorizedAt) }, { locale }),
			lastActivity: authorization.lastRenewedAt
				? m.account_connections_last_activity({ date: day(authorization.lastRenewedAt) }, { locale })
				: null,
			revokeTitle: m.account_connections_revoke_title({ application: name }, { locale }),
		};
	});

	const metered =
		patternReadEnabled &&
		authorizations.some((authorization) =>
			authorization.services.some((service) => service.id === PATTERN_READ_SERVICE.id),
		);

	return {
		title: m.account_connections_heading({}, { locale }),
		authorizations,
		messaging: {
			heading: m.account_connections_messaging_heading({}, { locale }),
			body: m.account_connections_messaging_body({}, { locale }),
			manage: m.account_connections_messaging_manage({}, { locale }),
			manageHref: localizeHref('/account/notifications/settings', { locale }),
			channels: [
				{ name: 'Telegram', linked: messaging.telegram },
				{ name: 'Discord', linked: messaging.discord },
			].map((channel) => ({
				...channel,
				status: channel.linked
					? m.account_connections_messaging_linked({}, { locale })
					: m.account_connections_messaging_unlinked({}, { locale }),
			})),
		},
		allowance: metered
			? {
					shared: m.account_connections_allowance(
						{
							account: formatNumber(PATTERN_READ_ALLOWANCE.perAccountPerDay, locale),
							client: formatNumber(PATTERN_READ_ALLOWANCE.perClientPerDay, locale),
						},
						{ locale },
					),
					read: m.account_connections_usage_read({}, { locale }),
					unavailable: m.account_data_section_unavailable({}, { locale }),
				}
			: null,
		copy: {
			intro: m.account_connections_intro({}, { locale }),
			emptyTitle: m.account_connections_empty_title({}, { locale }),
			emptyBody: m.account_connections_empty_body({}, { locale }),
			verified: m.auth_authorize_verified_domain({}, { locale }),
			selfDeclared: m.auth_authorize_self_declared({}, { locale }),
			reach: m.auth_authorize_allows_heading({}, { locale }),
			staysConnected: m.auth_authorize_scope_offline({}, { locale }),
			revoke: m.account_connections_revoke({}, { locale }),
			revokeConsequence: m.account_connections_revoke_consequence({}, { locale }),
			revoked: m.account_connections_revoked({}, { locale }),
			revokeFailed: m.account_connections_revoke_failed({}, { locale }),
		},
	};
};

export const actions: Actions = {
	revoke: async ({ request, locals }) => {
		if (!locals.user) redirect(303, localizeHref('/auth/login'));
		const command = await readCommandFields(request, ['authorizationId']);
		if (!command.ok) return fail(400, { revoked: false });
		await revokeApplicationAuthorization(locals.user.id, command.fields.authorizationId);
		return { revoked: true };
	},

	usage: async ({ locals }) => {
		if (!locals.user) redirect(303, localizeHref('/auth/login'));
		if (!patternReadEnabled) return fail(404, { usage: null });
		const admitted = await usageReads.limit(locals.user.id);
		if (!admitted.success) return fail(429, { usage: null });
		if (!usageLedger) return fail(503, { usage: null });
		try {
			const { used, limit, readAt } = await readPatternReadAccountUsage(usageLedger, locals.user.id, Date.now());
			const locale = locals.locale;
			return {
				usage: m.account_connections_usage(
					{
						used: formatNumber(used, locale),
						limit: formatNumber(limit, locale),
						time: formatDate(new Date(readAt), locale, {
							hour: '2-digit',
							minute: '2-digit',
							hourCycle: 'h23',
							timeZone: 'UTC',
						}),
					},
					{ locale },
				),
			};
		} catch (err) {
			logRepeatedFailure(
				'account-connections:usage',
				() => `[account-connections] usage cannot be read ${describeFailure(err)}`,
			);
			return fail(503, { usage: null });
		}
	},
};
