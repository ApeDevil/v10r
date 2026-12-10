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
	};
}
