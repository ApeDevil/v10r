import { render } from 'svelte/server';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import * as m from '#lib/paraglide/messages.js';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import { HOME_READING } from './_sections/home-reading.ts';

/**
 * The landing page is composed by hand and hydrated, so the build has no drawn markup to narrate:
 * its one reading is chosen here (`_sections/home-reading.ts`), as Code Garden's are
 * (`docs/blueprint/design/read-aloud.md`, "Hand-composed pages"). The control is drawn here, in the
 * locale being built, and placed as HTML, so neither its component nor its words ship in script;
 * so are the reading controls (pause, speed) the narration places beside it while it reads.
 */
export const load = ({ locals }) => ({
	readAloud:
		render(ReadAloud, {
			props: {
				target: HOME_READING,
				labels: readAloudLabels(m.home_instances_title({}, { locale: locals.locale }), locals.locale),
			},
		}).body.replace(/<!--[\s\S]*?-->/g, '') + readingControlsHtml(locals.locale),
});
