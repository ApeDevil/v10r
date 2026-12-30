import type { Locale } from '#lib/i18n/index.ts';
import { type CopyMessage, resolvedCopy } from '#lib/i18n/resolved-copy.ts';
import * as m from '#lib/paraglide/messages.js';

const WAYS_IN = {
	recoveryHeading: m.account_security_recovery_heading,
	recoveryBody: m.account_security_recovery_body,
	recoveryNone: m.account_security_recovery_none,
	recoveryLeft: m.account_security_recovery_left,
	recoveryCreate: m.account_security_recovery_create,
	recoveryReplace: m.account_security_recovery_replace,
	recoveryReplaceTitle: m.account_security_recovery_replace_title,
	recoveryReplaceBody: m.account_security_recovery_replace_body,
	recoveryOnce: m.account_security_recovery_once,
	recoveryCopy: m.account_security_recovery_copy,
	recoveryCopied: m.account_security_recovery_copied,
	recoveryCopyFailed: m.account_security_recovery_copy_failed,
	recoveryDownload: m.account_security_recovery_download,
	recoverySaved: m.account_security_recovery_saved,
	recoveryFailed: m.account_security_recovery_failed,
	onlyEmail: m.account_security_only_email,
	onlyOneWay: m.account_security_only_one_way,
	lastWayIn: m.account_security_last_way_in,
	wayInGone: m.account_security_way_in_gone,
	tooMany: m.account_security_too_many,
	providerLink: m.account_security_provider_link,
	providerUnlink: m.account_security_provider_unlink,
	providerUnlinkTitle: m.account_security_provider_unlink_title,
	providerUnlinkBody: m.account_security_provider_unlink_body,
	providerUnlinked: m.account_security_provider_unlinked,
	providerLinkFailed: m.account_security_provider_link_failed,
	providerTaken: m.account_security_provider_taken,
	freshTitle: m.account_security_fresh_title,
	freshBody: m.account_security_fresh_body,
	freshEmailNotEnough: m.account_security_fresh_email_not_enough,
	freshPasskey: m.account_security_fresh_passkey,
	freshProvider: m.account_security_fresh_provider,
	freshCode: m.account_security_fresh_code,
	freshEmail: m.account_security_fresh_email,
	freshCancel: m.account_security_fresh_cancel,
	freshFailed: m.account_security_fresh_failed,
} satisfies Record<string, CopyMessage>;

export type WaysInCopy = Record<keyof typeof WAYS_IN, string>;

const WITHOUT_ADDRESS = {
	onlyOneWay: m.account_security_only_one_way_no_address,
	lastWayIn: m.account_security_last_way_in_no_address,
} satisfies Partial<typeof WAYS_IN>;

export const waysInCopy = (locale: Locale, hasEmailAddress: boolean): WaysInCopy => ({
	...resolvedCopy(WAYS_IN, locale),
	...(hasEmailAddress ? {} : resolvedCopy(WITHOUT_ADDRESS, locale)),
});
