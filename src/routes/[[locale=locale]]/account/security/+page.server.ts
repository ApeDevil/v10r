import { createHash } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { requesterDevice } from '#lib/device-sign-in/requester-device.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { passkeysEnabled } from '#lib/server/auth/index.ts';
import { requireStepUp } from '#lib/server/auth/step-up.ts';
import { getUserOAuthSummary, getUserSessions, listPasskeyDtos, revokeSession } from '#lib/server/db/user/index.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { maskIp } from '#lib/server/privacy/index.ts';
import type { Actions, PageServerLoad } from './$types';

function deviceLabel(userAgent: string | null): string | null {
	if (!userAgent) return null;
	const { browser, system } = requesterDevice(userAgent);
	return browser || system ? [browser, system].filter(Boolean).join(' · ') : null;
}

/** Sessions are shown by an opaque digest — the raw token id never reaches the client list. */
function hashForDisplay(id: string): string {
	return createHash('sha256').update(id).digest('hex').slice(0, 12);
}

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	if (!locals.user || !locals.session) redirect(303, localizeHref('/auth/login'));

	setHeaders({ 'Cache-Control': 'no-store, private' });

	const currentSessionId = locals.session.id;

	const [passkeys, sessions, providers] = await Promise.all([
		passkeysEnabled ? listPasskeyDtos(locals.user.id) : Promise.resolve([]),
		getUserSessions(locals.user.id),
		getUserOAuthSummary(locals.user.id),
	]);

	return {
		title: m.nav_security(),
		passkeysEnabled,
		twoFactorEnabled: !!locals.user.twoFactorEnabled,
		providers: providers
			.filter((p) => p.provider !== 'credential')
			.map((p) => ({ provider: p.provider, linkedAt: p.linkedAt?.toISOString() ?? null })),
		deviceSignIn: {
			heading: m.account_device_sign_in_heading({}, { locale: locals.locale }),
			body: m.account_device_sign_in_body({}, { locale: locals.locale }),
			open: m.account_device_sign_in_open({}, { locale: locals.locale }),
			href: localizeHref('/auth/device'),
		},
		passkeys: passkeys.map((p) => ({
			id: p.id,
			name: p.name,
			authenticatorLabel: p.authenticatorLabel,
			deviceType: p.deviceType,
			backedUp: p.backedUp,
			createdAt: p.createdAt?.toISOString() ?? null,
			lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
		})),
		sessions: sessions.map((s) => {
			const isCurrent = s.id === currentSessionId;
			return {
				id: s.id,
				displayId: hashForDisplay(s.id),
				expiresAt: s.expiresAt.toISOString(),
				// Only the viewer's current connection shows its raw IP; prior sessions
				// are masked (matches the GDPR export — Art 15(4), third-party IPs).
				ipAddress: s.ipAddress ? (isCurrent ? s.ipAddress : maskIp(s.ipAddress)) : null,
				device: deviceLabel(s.userAgent),
				isCurrent,
			};
		}),
	};
};

export const actions: Actions = {
	revokeSession: async ({ request, locals }) => {
		if (!locals.user || !locals.session) redirect(303, localizeHref('/auth/login'));

		// Sensitive action: needs a fresh second-factor check when TOTP is enrolled.
		// The client opens StepUpDialog on `stepUpRequired` and resubmits.
		if (!(await requireStepUp(locals.user, locals.session.id))) {
			return fail(403, { stepUpRequired: true });
		}

		const command = await readCommandFields(request, ['sessionId']);
		if (!command.ok) return fail(400, { error: 'Missing session ID' });
		const { sessionId } = command.fields;

		// Only allow revoking own sessions (not the current one)
		await revokeSession(sessionId, locals.user.id, locals.session?.id ?? '');

		return { success: true };
	},
};
