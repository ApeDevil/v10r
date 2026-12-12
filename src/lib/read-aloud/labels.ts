/**
 * The words of one Read aloud control, resolved for one locale where the page is written (a
 * `+page.server.ts`), so only the words of that language travel, as data. Each name says which text
 * it reads: a page with several controls never has two that sound alike.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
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
 * a whole document from its title to its end ("Listen to document"), so the two never sound alike.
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
	preview: m.composites_voice_assistance_preview,
	reset: m.composites_voice_assistance_reset,
} as const;

/** The words of Voice Assistance (`VoiceAssistance.svelte`), for one locale. */
export type VoiceAssistanceLabels = { -readonly [K in keyof typeof VOICE_ASSISTANCE]: string };

export function voiceAssistanceLabels(locale: Locale): VoiceAssistanceLabels {
	const labels = {} as VoiceAssistanceLabels;
	for (const key of Object.keys(VOICE_ASSISTANCE) as Array<keyof VoiceAssistanceLabels>)
		labels[key] = VOICE_ASSISTANCE[key]({}, { locale });
	return labels;
}
