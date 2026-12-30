import { createHash } from 'node:crypto';
import { fail, redirect } from '@sveltejs/kit';
import { requesterDevice } from '#lib/device-sign-in/requester-device.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { accountRecoveryCodeSummary, replaceAccountRecoveryCodes } from '#lib/server/auth/account-recovery-codes.ts';
import { WAY_IN_CHANGE_LIMIT } from '#lib/server/auth/config.ts';
import { type FactorChangeAction, onFactorChanged } from '#lib/server/auth/factor-changes.ts';
import { offeredSignInProviders, passkeysEnabled } from '#lib/server/auth/index.ts';
import { requireStepUp } from '#lib/server/auth/step-up.ts';
import {
	removePasskey,
	unlinkProvider,
	type WayInRemoval,
	wayInChangeStanding,
	waysBesidesEmail,
} from '#lib/server/auth/ways-in.ts';
import {
	getUserSessions,
	isPlaceholderAddress,
	listLinkedProviders,
	listPasskeyDtos,
	revokeSession,
} from '#lib/server/db/user/index.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { maskIp } from '#lib/server/privacy/index.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { waysInCopy } from './ways-in-copy.ts';

const wayInChangeLimiter = createLimiter(
	'rl:auth:way-in-change',
	WAY_IN_CHANGE_LIMIT.max,
	WAY_IN_CHANGE_LIMIT.window,
	'closed',
);

async function admitWayInChange(event: RequestEvent) {
	const { user, session } = event.locals;
	if (!user || !session) redirect(303, localizeHref('/auth/login'));
	const standing = await wayInChangeStanding(user.id, session.id);
	if (standing === 'needs-second-factor') return { refusal: fail(403, { stepUpRequired: true }) };
	if (standing === 'needs-fresh-sign-in') return { refusal: fail(403, { freshSignInRequired: true }) };
	if (!(await wayInChangeLimiter.limit(user.id)).success)
		return { refusal: fail(429, { problem: 'too-many' as const }) };
	const report = (action: FactorChangeAction, revokeSiblings: boolean) =>
		onFactorChanged({
			userId: user.id,
			userEmail: user.email,
			action,
			ip: getClientIp(event),
			revokeSiblings,
			currentSessionToken: session.token,
		});
	return { userId: user.id, report };
}

async function removeWayInFrom(
	event: RequestEvent,
	remove: (userId: string, id: string) => Promise<WayInRemoval>,
	action: FactorChangeAction,
) {
	const admitted = await admitWayInChange(event);
	if (admitted.refusal) return admitted.refusal;
	const command = await readCommandFields(event.request, ['id']);
	if (!command.ok) return fail(400, { problem: 'not-found' as const });
	const removal = await remove(admitted.userId, command.fields.id);
	if (removal !== 'removed') return fail(removal === 'last-way-in' ? 409 : 404, { problem: removal });
	await admitted.report(action, true);
	return { removed: true };
}

function providerLinkProblem(error: string | null): 'taken' | 'failed' | null {
	if (!error) return null;
	return error === 'account_already_linked_to_different_user' ? 'taken' : 'failed';
}

function deviceLabel(userAgent: string | null): string | null {
	if (!userAgent) return null;
	const { browser, system } = requesterDevice(userAgent);
	return browser || system ? [browser, system].filter(Boolean).join(' · ') : null;
}

/** Sessions are shown by an opaque digest — the raw token id never reaches the client list. */
function hashForDisplay(id: string): string {
	return createHash('sha256').update(id).digest('hex').slice(0, 12);
}

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	if (!locals.user || !locals.session) redirect(303, localizeHref('/auth/login'));

	setHeaders({ 'Cache-Control': 'no-store, private' });

	const currentSessionId = locals.session.id;

	const [passkeys, sessions, providers, recoveryCodes] = await Promise.all([
		passkeysEnabled ? listPasskeyDtos(locals.user.id) : Promise.resolve([]),
		getUserSessions(locals.user.id),
		listLinkedProviders(locals.user.id),
		accountRecoveryCodeSummary(locals.user.id),
	]);

	return {
		title: m.nav_security(),
		passkeysEnabled,
		twoFactorEnabled: !!locals.user.twoFactorEnabled,
		copy: waysInCopy(locals.locale, !isPlaceholderAddress(locals.user.email)),
		providers: providers.map(({ id, provider }) => ({ id, provider })),
		offeredSignInProviders,
		providerLinkProblem: providerLinkProblem(url.searchParams.get('error')),
		recoveryCodes: { left: recoveryCodes.left, createdAt: recoveryCodes.createdAt?.toISOString() ?? null },
		waysBesidesEmail: waysBesidesEmail({
			passkeys: passkeys.length,
			providers: providers.length,
			recoveryCodesLeft: recoveryCodes.left,
		}),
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
	createRecoveryCodes: async (event) => {
		const admitted = await admitWayInChange(event);
		if (admitted.refusal) return admitted.refusal;
		const recoveryCodes = await replaceAccountRecoveryCodes(admitted.userId);
		await admitted.report('recovery_codes.created', false);
		return { recoveryCodes };
	},

	removePasskey: (event) => removeWayInFrom(event, removePasskey, 'passkey.removed'),

	unlinkProvider: (event) => removeWayInFrom(event, unlinkProvider, 'provider.unlinked'),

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
