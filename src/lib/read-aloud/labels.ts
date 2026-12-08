/**
 * The words of one Read aloud control, resolved for one locale where the page is written (a
 * `+page.server.ts`), so only the words of that language travel, as data. Each name says which text
 * it reads: a page with several controls never has two that sound alike.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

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

/** The labels of a control that reads the text titled `section`. */
export function readAloudLabels(section: string, locale: Locale): ReadAloudLabels {
	const options = { locale };
	return {
		action: m.composites_read_aloud_action({}, options),
		stop: m.composites_read_aloud_stop({}, options),
		noVoice: m.composites_read_aloud_no_voice({}, options),
		name: m.composites_read_aloud_action_aria({ section }, options),
		stopName: m.composites_read_aloud_stop_aria({ section }, options),
		unavailableName: m.composites_read_aloud_no_voice_aria({ section }, options),
	};
}
