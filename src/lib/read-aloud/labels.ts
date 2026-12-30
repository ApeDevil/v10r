/**
 * The words of one Read aloud control, resolved for one locale where the page is written (a
 * `+page.server.ts`), so only the words of that language travel, as data. Each name says which text
 * it reads: a page with several controls never has two that sound alike.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { RUNTIME_SHOWN_SIZE, THORSTEN_CC0 } from '#lib/showcases/read-aloud/voice-manifest.ts';
import { READING_RATES } from './reading-rate.ts';

export interface ReadAloudLabels {
	/** Shown beside the icon where there is room. */
	action: string;
	stop: string;
	noVoice: string;
	/** The accessible names, each naming the text the control reads. */
	name: string;
	stopName: string;
	unavailableName: string;
}

/**
 * What a control reads: `section`, one section or region of a page ("Read aloud: …"), or `document`,
 * a whole document from its title to its end ("Read aloud: the whole page, …"), so the two never sound alike.
 */
export type ReadingMode = 'section' | 'document';

/** The labels of a control that reads the text titled `section`. */
export function readAloudLabels(section: string, locale: Locale, mode: ReadingMode = 'section'): ReadAloudLabels {
	const options = { locale };
	const words = { section };
	if (mode === 'document')
		return {
			action: m.composites_read_aloud_document_action({}, options),
			stop: m.composites_read_aloud_stop({}, options),
			noVoice: m.composites_read_aloud_no_voice({}, options),
			name: m.composites_read_aloud_document_aria(words, options),
			stopName: m.composites_read_aloud_document_stop_aria(words, options),
			unavailableName: m.composites_read_aloud_document_no_voice_aria(words, options),
		};
	return {
		action: m.composites_read_aloud_action({}, options),
		stop: m.composites_read_aloud_stop({}, options),
		noVoice: m.composites_read_aloud_no_voice({}, options),
		name: m.composites_read_aloud_action_aria(words, options),
		stopName: m.composites_read_aloud_stop_aria(words, options),
		unavailableName: m.composites_read_aloud_no_voice_aria(words, options),
	};
}

/** The words of the reading controls beside a reading that plays (`ReadAloudPlayer.svelte`). */
export interface ReadingControlLabels {
	/** The group's accessible name. */
	group: string;
	pause: string;
	resume: string;
	speed: string;
	/** Each speed of `READING_RATES`, formatted for the language ("1,25×"). */
	rates: string[];
	/** Opens Voice Assistance on its Voices view. */
	settings: string;
}

export function readingControlLabels(locale: Locale): ReadingControlLabels {
	const options = { locale };
	const number = new Intl.NumberFormat(locale);
	return {
		group: m.composites_read_aloud_controls_aria({}, options),
		pause: m.composites_read_aloud_pause({}, options),
		resume: m.composites_read_aloud_resume({}, options),
		speed: m.composites_read_aloud_speed({}, options),
		rates: READING_RATES.map((rate) => `${number.format(rate)}×`),
		settings: m.composites_read_aloud_settings({}, options),
	};
}

const VOICE_ASSISTANCE = {
	title: m.composites_voice_assistance_title,
	close: m.composites_voice_assistance_close,
	lead: m.composites_voice_assistance_lead,
	unsupported: m.composites_voice_assistance_unsupported,
	pending: m.composites_voice_assistance_pending,
	empty: m.composites_voice_assistance_empty,
	remote: m.composites_voice_assistance_remote,
	missing: m.composites_voice_assistance_missing,
	error: m.composites_voice_assistance_error,
	ready: m.composites_voice_assistance_ready,
	recheck: m.composites_voice_assistance_recheck,
	return: m.composites_voice_assistance_return,
	status: m.composites_voice_assistance_status,
	setup: m.composites_voice_assistance_setup,
	voices: m.composites_voice_assistance_voices,
	factApi: m.composites_voice_assistance_fact_api,
	factYes: m.composites_voice_assistance_fact_yes,
	factNo: m.composites_voice_assistance_fact_no,
	factLocal: m.composites_voice_assistance_fact_local,
	factRemote: m.composites_voice_assistance_fact_remote,
	factLanguages: m.composites_voice_assistance_fact_languages,
	factMissing: m.composites_voice_assistance_fact_missing,
	factNote: m.composites_voice_assistance_fact_note,
	platformNote: m.composites_voice_assistance_platform_note,
	platformOther: m.composites_voice_assistance_platform_other,
	afterwards: m.composites_voice_assistance_afterwards,
	source: m.composites_voice_assistance_source,
	linuxCheck: m.composites_voice_assistance_linux_check,
	linuxInstall: m.composites_voice_assistance_linux_install,
	linuxDebian: m.composites_voice_assistance_linux_debian,
	linuxFedora: m.composites_voice_assistance_linux_fedora,
	linuxOther: m.composites_voice_assistance_linux_other,
	linuxFirefox: m.composites_voice_assistance_linux_firefox,
	linuxChrome: m.composites_voice_assistance_linux_chrome,
	linuxPiper: m.composites_voice_assistance_linux_piper,
	piperProject: m.composites_voice_assistance_piper_project,
	piperSamples: m.composites_voice_assistance_piper_samples,
	windowsInstall: m.composites_voice_assistance_windows_install,
	windowsEdge: m.composites_voice_assistance_windows_edge,
	macosInstall: m.composites_voice_assistance_macos_install,
	iosInstall: m.composites_voice_assistance_ios_install,
	androidInstall: m.composites_voice_assistance_android_install,
	androidNote: m.composites_voice_assistance_android_note,
	otherInstall: m.composites_voice_assistance_other_install,
	fallback: m.composites_voice_assistance_fallback,
	voicesIntro: m.composites_voice_assistance_voices_intro,
	automatic: m.composites_voice_assistance_automatic,
	none: m.composites_voice_assistance_none,
	play: m.composites_voice_assistance_play,
	stopSample: m.composites_voice_assistance_stop_sample,
	installed: m.composites_voice_assistance_installed,
	reset: m.composites_voice_assistance_reset,
	trouble: m.composites_voice_assistance_trouble,
	troubleIntro: m.composites_voice_assistance_trouble_intro,
	troubleVolume: m.composites_voice_assistance_trouble_volume,
	troubleOutput: m.composites_voice_assistance_trouble_output,
	troubleVoices: m.composites_voice_assistance_trouble_voices,
	troubleSystem: m.composites_voice_assistance_trouble_system,
	troubleBrowser: m.composites_voice_assistance_trouble_browser,
	troubleTest: m.composites_voice_assistance_trouble_test,
	provisionedHeading: m.composites_voice_assistance_provisioned_heading,
	provisionedIntro: m.composites_voice_assistance_provisioned_intro,
	provisionedOfflineLabel: m.composites_voice_assistance_provisioned_offline_label,
	provisionedOffline: m.composites_voice_assistance_provisioned_offline,
	provisionedCompute: m.composites_voice_assistance_provisioned_compute,
	provisionedChoice: m.composites_voice_assistance_provisioned_choice,
	provisionedKept: m.composites_voice_assistance_provisioned_kept,
} as const;

/**
 * The showcase's words about the downloaded voice that the offer in Voice Assistance repeats, keyed
 * as the showcase keys them (`showcase_read_aloud_<key>`), with the voice's own figures filled in.
 */
const PROVISIONED_OFFER = {
	offer_open: m.showcase_read_aloud_offer_open,
	fact_voice_label: m.showcase_read_aloud_fact_voice_label,
	fact_voice: m.showcase_read_aloud_fact_voice,
	fact_source_label: m.showcase_read_aloud_fact_source_label,
	fact_source: m.showcase_read_aloud_fact_source,
	fact_license_label: m.showcase_read_aloud_fact_license_label,
	fact_license: m.showcase_read_aloud_fact_license,
	fact_lineage_label: m.showcase_read_aloud_fact_lineage_label,
	fact_lineage: m.showcase_read_aloud_fact_lineage,
	fact_size_label: m.showcase_read_aloud_fact_size_label,
	fact_size: m.showcase_read_aloud_fact_size,
	fact_hosts_label: m.showcase_read_aloud_fact_hosts_label,
	fact_hosts: m.showcase_read_aloud_fact_hosts,
	fact_transfer_label: m.showcase_read_aloud_fact_transfer_label,
	fact_transfer: m.showcase_read_aloud_fact_transfer,
	fact_basis_label: m.showcase_read_aloud_fact_basis_label,
	fact_basis: m.showcase_read_aloud_fact_basis,
	fact_storage_label: m.showcase_read_aloud_fact_storage_label,
	fact_storage: m.showcase_read_aloud_fact_storage,
	fact_compute_label: m.showcase_read_aloud_fact_compute_label,
	fact_integrity_label: m.showcase_read_aloud_fact_integrity_label,
	fact_integrity: m.showcase_read_aloud_fact_integrity,
	fact_limits_label: m.showcase_read_aloud_fact_limits_label,
	fact_limits: m.showcase_read_aloud_fact_limits,
	download: m.showcase_read_aloud_download,
	decline: m.showcase_read_aloud_decline,
	cancel: m.showcase_read_aloud_cancel,
	delete: m.showcase_read_aloud_delete,
	unreleased: m.showcase_read_aloud_unreleased,
	status_declined: m.showcase_read_aloud_status_declined,
	status_checking: m.showcase_read_aloud_status_checking,
	status_downloading: m.showcase_read_aloud_status_downloading,
	status_downloading_unknown: m.showcase_read_aloud_status_downloading_unknown,
	role_model: m.showcase_read_aloud_role_model,
	role_config: m.showcase_read_aloud_role_config,
	status_loading: m.showcase_read_aloud_status_loading,
	status_ready: m.showcase_read_aloud_status_ready,
	status_speaking: m.showcase_read_aloud_status_speaking,
	status_deleted: m.showcase_read_aloud_status_deleted,
	failure_cancelled: m.showcase_read_aloud_failure_cancelled,
	failure_unavailable: m.showcase_read_aloud_failure_unavailable,
	failure_rate_limited: m.showcase_read_aloud_failure_rate_limited,
	failure_redirected: m.showcase_read_aloud_failure_redirected,
	failure_too_large: m.showcase_read_aloud_failure_too_large,
	failure_integrity: m.showcase_read_aloud_failure_integrity,
	failure_config: m.showcase_read_aloud_failure_config,
	failure_storage: m.showcase_read_aloud_failure_storage,
	failure_unsupported: m.showcase_read_aloud_failure_unsupported,
	failure_runtime: m.showcase_read_aloud_failure_runtime,
	failure_synthesis: m.showcase_read_aloud_failure_synthesis,
	failure_corrupted: m.showcase_read_aloud_failure_corrupted,
	failure_source_removed: m.showcase_read_aloud_failure_source_removed,
	failure_source_blocked: m.showcase_read_aloud_failure_source_blocked,
	failure_runtime_removed: m.showcase_read_aloud_failure_runtime_removed,
	failure_runtime_blocked: m.showcase_read_aloud_failure_runtime_blocked,
} as const;

export type ProvisionedOfferLabels = Record<keyof typeof PROVISIONED_OFFER, string>;

type FilledMessage = (inputs: Record<string, string>, options: { locale: Locale }) => string;

/** The downloaded voice's figures as its messages name them; progress stays a placeholder the browser fills. */
export function provisionedVoiceFigures(locale: Locale): Record<string, string> {
	const voice = THORSTEN_CC0;
	return {
		role: '{role}',
		received: '{received}',
		total: '{total}',
		host: '{host}',
		name: voice.name,
		rate: new Intl.NumberFormat(locale).format(voice.sampleRate),
		revision: voice.revision.slice(0, 7),
		model: voice.model.shownSize,
		config: voice.config.shownSize,
		runtime: RUNTIME_SHOWN_SIZE,
		size: voice.model.shownSize,
	};
}

export function provisionedOfferLabels(locale: Locale): ProvisionedOfferLabels {
	const inputs = provisionedVoiceFigures(locale);
	return Object.fromEntries(
		Object.entries(PROVISIONED_OFFER as unknown as Record<string, FilledMessage>).map(([key, message]) => [
			key,
			message(inputs, { locale }),
		]),
	) as ProvisionedOfferLabels;
}

/** The words of Voice Assistance (`VoiceAssistance.svelte`), for one locale. */
export type VoiceAssistanceLabels = { -readonly [K in keyof typeof VOICE_ASSISTANCE]: string };

export function voiceAssistanceLabels(locale: Locale): VoiceAssistanceLabels {
	const labels = {} as VoiceAssistanceLabels;
	for (const key of Object.keys(VOICE_ASSISTANCE) as Array<keyof VoiceAssistanceLabels>)
		labels[key] = VOICE_ASSISTANCE[key]({}, { locale });
	return labels;
}
