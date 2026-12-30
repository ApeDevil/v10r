import type { Locale } from '#lib/i18n/index.ts';
import { type CopyMessage, resolvedCopy } from '#lib/i18n/resolved-copy.ts';
import * as m from '#lib/paraglide/messages.js';

const RECOVERY = {
	title: m.auth_recovery_title,
	intro: m.auth_recovery_intro,
	effect: m.auth_recovery_effect,
	codeLabel: m.auth_recovery_code_label,
	submit: m.auth_recovery_submit,
	refused: m.auth_recovery_refused,
	tooMany: m.auth_recovery_too_many,
	noCode: m.auth_recovery_no_code,
	back: m.auth_recovery_back,
	notLinked: m.auth_recovery_not_linked,
	providerFailed: m.auth_recovery_provider_failed,
	signedIn: m.auth_recovery_signed_in,
	next: m.auth_recovery_next,
	addPasskey: m.auth_recovery_add_passkey,
	passkeyAdded: m.auth_recovery_passkey_added,
	passkeyFailed: m.auth_recovery_passkey_failed,
	expired: m.auth_recovery_expired,
	codesLeft: m.auth_recovery_codes_left,
	security: m.auth_recovery_security,
} satisfies Record<string, CopyMessage>;

export type AccountRecoveryCopy = Record<keyof typeof RECOVERY, string>;

export const accountRecoveryCopy = (locale: Locale): AccountRecoveryCopy => resolvedCopy(RECOVERY, locale);
