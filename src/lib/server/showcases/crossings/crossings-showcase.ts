import type { Locale } from '#lib/i18n/index.ts';
import { resolvedCopy } from '#lib/i18n/resolved-copy.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	CROSSINGS,
	type CrossingContract,
	type CrossingKind,
	type KeyExchange,
	SECURITY_QUESTIONS,
} from '#lib/server/crossings/index.ts';

const KINDS: Record<CrossingKind, typeof m.showcase_crossings_kind_browser> = {
	browser: m.showcase_crossings_kind_browser,
	store: m.showcase_crossings_kind_store,
	'outside-service': m.showcase_crossings_kind_outside_service,
	'incoming-call': m.showcase_crossings_kind_incoming_call,
	agent: m.showcase_crossings_kind_agent,
	'own-service': m.showcase_crossings_kind_own_service,
	'name-lookup': m.showcase_crossings_kind_name_lookup,
};

const MAP_WORDS = {
	heading: m.showcase_crossings_map_heading,
	intro: m.showcase_crossings_map_intro,
	language: m.showcase_crossings_map_language,
	source: m.showcase_crossings_map_source,
	kinds: m.showcase_crossings_map_kinds,
	carries: m.showcase_crossings_carries,
	gap: m.showcase_crossings_gap,
	keyExchange: m.showcase_crossings_key_exchange,
};

const QUESTIONS = {
	remove: m.showcase_crossings_question_remove,
	identify: m.showcase_crossings_question_identify,
	limit: m.showcase_crossings_question_limit,
	protect: m.showcase_crossings_question_protect,
	contain: m.showcase_crossings_question_contain,
	replace: m.showcase_crossings_question_replace,
	prove: m.showcase_crossings_question_prove,
};

const STANDINGS = {
	enforced: m.showcase_crossings_standing_enforced,
	decided: m.showcase_crossings_standing_decided,
	weak: m.showcase_crossings_standing_weak,
	missing: m.showcase_crossings_standing_missing,
	unknown: m.showcase_crossings_standing_unknown,
	stated: m.showcase_crossings_key_exchange_stated,
	measured: m.showcase_crossings_key_exchange_measured,
};

const AGREEMENT_WORDS = {
	heading: m.showcase_crossings_agree_heading,
	intro: m.showcase_crossings_agree_intro,
	run: m.showcase_crossings_agree_run,
	again: m.showcase_crossings_agree_again,
	view: m.showcase_crossings_agree_view,
	sides: m.showcase_crossings_agree_view_sides,
	eavesdropper: m.showcase_crossings_agree_view_eavesdropper,
	phone: m.showcase_crossings_agree_phone,
	site: m.showcase_crossings_agree_site,
	secret: m.showcase_crossings_agree_secret,
	open: m.showcase_crossings_agree_open,
	key: m.showcase_crossings_agree_key,
	message: m.showcase_crossings_agree_message,
	neverSent: m.showcase_crossings_agree_never_sent,
	notKnown: m.showcase_crossings_agree_not_known,
	realParts: m.showcase_crossings_agree_real,
	simplifiedParts: m.showcase_crossings_agree_simplified,
};

const ATTACK_WORDS = {
	pick: m.showcase_crossings_attack_pick,
	run: m.showcase_crossings_attack_run,
	protection: m.showcase_crossings_attack_protection,
	you: m.showcase_crossings_attack_by_you,
	attacker: m.showcase_crossings_attack_by_attacker,
	worked: m.showcase_crossings_verdict_worked,
	limited: m.showcase_crossings_verdict_limited,
	failed: m.showcase_crossings_verdict_failed,
};

const MESSAGE_ATTACK_WORDS = {
	heading: m.showcase_crossings_attack_heading,
	intro: m.showcase_crossings_attack_intro,
	target: m.showcase_crossings_attack_by_site,
	realParts: m.showcase_crossings_attack_real,
	simplifiedParts: m.showcase_crossings_attack_simplified,
	'open-later': m.showcase_crossings_attack_open_later,
	'send-again': m.showcase_crossings_attack_send_again,
	'steal-pass': m.showcase_crossings_attack_steal_pass,
	'fresh-keys': m.showcase_crossings_protection_fresh_keys,
	'counted-once': m.showcase_crossings_protection_counted_once,
	'pass-expires': m.showcase_crossings_protection_pass_expires,
	'pass-bound': m.showcase_crossings_protection_pass_bound,
	sealedSent: m.showcase_crossings_event_sealed_sent,
	recorded: m.showcase_crossings_event_recorded,
	mainKeyLeaks: m.showcase_crossings_event_main_key_leaks,
	recordingOpens: m.showcase_crossings_event_recording_opens,
	recordingStaysShut: m.showcase_crossings_event_recording_stays_shut,
	orderSent: m.showcase_crossings_event_order_sent,
	orderAccepted: m.showcase_crossings_event_order_accepted,
	orderRepeated: m.showcase_crossings_event_order_repeated,
	orderRefused: m.showcase_crossings_event_order_refused,
	passIssued: m.showcase_crossings_event_pass_issued,
	passCopied: m.showcase_crossings_event_pass_copied,
	passShownAtOnce: m.showcase_crossings_event_pass_shown_at_once,
	passShownNextDay: m.showcase_crossings_event_pass_shown_next_day,
	welcome: m.showcase_crossings_event_welcome,
	expired: m.showcase_crossings_event_expired,
	otherDevice: m.showcase_crossings_event_other_device,
};

const GARAGE_WORDS = {
	heading: m.showcase_crossings_garage_heading,
	intro: m.showcase_crossings_garage_intro,
	start: m.showcase_crossings_garage_start,
	loading: m.showcase_crossings_garage_loading,
	unavailable: m.showcase_crossings_garage_unavailable,
	remote: m.showcase_crossings_garage_remote,
	openDoor: m.showcase_crossings_garage_open,
	closeDoor: m.showcase_crossings_garage_close,
	doorOpen: m.showcase_crossings_garage_door_open,
	doorClosed: m.showcase_crossings_garage_door_closed,
	realParts: m.showcase_crossings_garage_real,
	simplifiedParts: m.showcase_crossings_garage_simplified,
	target: m.showcase_crossings_attack_by_door,
	'open-later': m.showcase_crossings_attack_open_later,
	'send-again': m.showcase_crossings_attack_send_again,
	'pose-as-remote': m.showcase_crossings_attack_pose_as_remote,
	FreshExchange: m.showcase_crossings_protection_fresh_exchange,
	ReplayMemory: m.showcase_crossings_protection_replay_memory,
	Authentication: m.showcase_crossings_protection_authentication,
	pressedOpen: m.showcase_crossings_event_pressed_open,
	pressedClose: m.showcase_crossings_event_pressed_close,
	remoteKeysStolen: m.showcase_crossings_event_remote_keys_stolen,
	recordingRead: m.showcase_crossings_event_recording_read,
	recordingUnreadable: m.showcase_crossings_event_recording_unreadable,
	recordingPlayed: m.showcase_crossings_event_recording_played,
	repeatRefused: m.showcase_crossings_event_repeat_refused,
	posed: m.showcase_crossings_event_posed,
	poserRefused: m.showcase_crossings_event_poser_refused,
	doorOpens: m.showcase_crossings_event_door_opens,
};

const PAGE_WORDS = {
	lede: m.showcase_crossings_lede,
	real: m.showcase_crossings_real,
	simplified: m.showcase_crossings_simplified,
	unsupported: m.showcase_crossings_unsupported,
	messageText: m.showcase_crossings_agree_message_text,
};

/** What a visitor may see of a contract: no file, no endpoint and no host of it. */
function shownCrossing({ id, label, from, to, carries, answers, keyExchange }: CrossingContract, locale: Locale) {
	return {
		id,
		label,
		from,
		to,
		carries,
		answers: SECURITY_QUESTIONS.map((question) => {
			const given = answers[question];
			return {
				question,
				standing: given.standing,
				answer: 'answer' in given ? given.answer : undefined,
				gap: 'gap' in given ? given.gap : undefined,
			};
		}),
		keyExchange: shownKeyExchange(keyExchange, locale),
	};
}

function shownKeyExchange(keyExchange: KeyExchange, locale: Locale) {
	const day = (date: string) =>
		new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date));
	switch (keyExchange.standing) {
		case 'measured':
			return { standing: 'measured', answer: keyExchange.group, day: day(keyExchange.measuredOn) } as const;
		case 'stated by the provider':
			return { standing: 'stated', answer: keyExchange.statement, day: day(keyExchange.readOn) } as const;
		case 'unknown':
			return { standing: 'unknown', gap: m.showcase_crossings_key_exchange_unknown({}, { locale }) } as const;
	}
}

export function crossingsShowcase(locale: Locale) {
	return {
		words: resolvedCopy(PAGE_WORDS, locale),
		map: {
			words: resolvedCopy(MAP_WORDS, locale),
			questions: resolvedCopy(QUESTIONS, locale),
			standings: resolvedCopy(STANDINGS, locale),
			kinds: (Object.keys(KINDS) as CrossingKind[])
				.map((kind) => ({
					kind,
					name: KINDS[kind]({}, { locale }),
					crossings: CROSSINGS.filter((crossing) => crossing.kind === kind).map((crossing) =>
						shownCrossing(crossing, locale),
					),
				}))
				.filter(({ crossings }) => crossings.length > 0),
		},
		agreement: resolvedCopy(AGREEMENT_WORDS, locale),
		attack: resolvedCopy(ATTACK_WORDS, locale),
		messageAttacks: resolvedCopy(MESSAGE_ATTACK_WORDS, locale),
		garage: resolvedCopy(GARAGE_WORDS, locale),
	};
}
