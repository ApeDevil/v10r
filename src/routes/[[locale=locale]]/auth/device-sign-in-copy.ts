import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

type Message = (inputs: never, options: { locale: Locale }) => string;

const PLACEHOLDERS = new Proxy({}, { get: (_, name) => `{${String(name)}}` }) as never;

const REQUEST = {
	heading: m.auth_device_request_heading,
	body: m.auth_device_request_body,
	start: m.auth_device_request_start,
	codeLabel: m.auth_device_request_code_label,
	instructions: m.auth_device_request_instructions,
	qrLabel: m.auth_device_request_qr_label,
	expires: m.auth_device_request_expires,
	neverShare: m.auth_device_request_never_share,
	waiting: m.auth_device_request_waiting,
	claimed: m.auth_device_request_claimed,
	approved: m.auth_device_request_approved,
	continueAs: m.auth_device_request_continue,
	notMe: m.auth_device_request_not_me,
	denied: m.auth_device_request_denied,
	expired: m.auth_device_request_expired,
	cancelled: m.auth_device_request_cancelled,
	cancel: m.auth_device_request_cancel,
	again: m.auth_device_request_again,
	retry: m.auth_device_request_retry,
	retryNote: m.auth_device_request_retry_note,
	refused: m.auth_device_request_refused,
	busy: m.auth_device_request_busy,
	stopped: m.auth_device_request_stopped,
	check: m.auth_device_request_check,
	errorRate: m.auth_device_error_rate,
	errorGeneric: m.auth_device_error_generic,
} satisfies Record<string, Message>;

const APPROVAL = {
	title: m.auth_device_approve_title,
	intro: m.auth_device_approve_intro,
	signedInAs: m.auth_device_approve_signed_in_as,
	signInFirst: m.auth_device_approve_sign_in_first,
	signIn: m.auth_device_approve_sign_in,
	codeLabel: m.auth_device_approve_code_label,
	continue: m.auth_device_approve_continue,
	codeUnavailable: m.auth_device_approve_code_unavailable,
	requestHeading: m.auth_device_approve_request_heading,
	device: m.auth_device_approve_device,
	deviceUnknown: m.auth_device_approve_device_unknown,
	deviceDetails: m.auth_device_approve_device_details,
	times: m.auth_device_approve_times,
	account: m.auth_device_approve_account,
	warning: m.auth_device_approve_warning,
	approve: m.auth_device_approve_approve,
	deny: m.auth_device_approve_deny,
	adminNotice: m.auth_device_approve_admin_notice,
	verifyAgain: m.auth_device_approve_verify_again,
	verifySecondFactor: m.auth_device_approve_verify_second_factor,
	verifySignIn: m.auth_device_approve_verify_sign_in,
	approved: m.auth_device_approve_approved,
	manageSessions: m.auth_device_approve_manage_sessions,
	denied: m.auth_device_approve_denied,
	dailyLimit: m.auth_device_approve_daily_limit,
	gone: m.auth_device_approve_gone,
	another: m.auth_device_approve_another,
	errorRate: m.auth_device_error_rate,
	errorGeneric: m.auth_device_error_generic,
} satisfies Record<string, Message>;

export type DeviceSignInRequestCopy = Record<keyof typeof REQUEST, string>;
export type DeviceSignInApprovalCopy = Record<keyof typeof APPROVAL, string>;

function resolved<K extends string>(words: Record<K, Message>, locale: Locale): Record<K, string> {
	return Object.fromEntries(
		Object.entries<Message>(words).map(([key, message]) => [key, message(PLACEHOLDERS, { locale })]),
	) as Record<K, string>;
}

export const deviceSignInRequestCopy = (locale: Locale): DeviceSignInRequestCopy => resolved(REQUEST, locale);
export const deviceSignInApprovalCopy = (locale: Locale): DeviceSignInApprovalCopy => resolved(APPROVAL, locale);
