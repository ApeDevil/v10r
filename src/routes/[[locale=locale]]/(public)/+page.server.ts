import { render } from 'svelte/server';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import * as m from '#lib/paraglide/messages.js';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import CapabilityTaxonomy from './_sections/CapabilityTaxonomy.svelte';
import DisciplineGateways from './_sections/DisciplineGateways.svelte';
import { homeGateways } from './_sections/home-gateways.ts';
import { HOME_READING } from './_sections/home-reading.ts';
import ShowcaseOverview from './_sections/ShowcaseOverview.svelte';

const drawn = (body: string) => body.replace(/<!--[\s\S]*?-->/g, '');

/**
 * The landing page is composed by hand and hydrated, so the build has no drawn markup to narrate:
 * its one reading is chosen here (`_sections/home-reading.ts`), as Code Garden's are
 * (`docs/blueprint/design/read-aloud.md`, "Hand-composed pages"). The control is drawn here, in the
 * locale being built, and placed as HTML, so neither its component nor its words ship in script;
 * so are the reading controls (pause, speed) the narration places beside it while it reads.
 *
 * The discipline gateways, the showcase overview and the stack are static links and drawings: they
 * are drawn here too and placed as HTML, so they cost the page no script and their words travel
 * once, in the locale being built.
 */
export const load = ({ locals }) => {
	const sections = homeGateways(locals.locale);
	return {
		readAloud:
			drawn(
				render(ReadAloud, {
					props: {
						target: HOME_READING,
						labels: readAloudLabels(m.home_instances_title({}, { locale: locals.locale }), locals.locale),
					},
				}).body,
			) + readingControlsHtml(locals.locale),
		disciplines: drawn(render(DisciplineGateways, { props: { disciplines: sections.disciplines } }).body),
		showcases: drawn(render(ShowcaseOverview, { props: { showcases: sections.showcases } }).body),
		taxonomy: drawn(render(CapabilityTaxonomy, { props: { taxonomy: sections.taxonomy } }).body),
	};
};
