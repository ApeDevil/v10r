import { render } from 'svelte/server';
import ReadAloud from '#lib/components/composites/read-aloud/ReadAloud.svelte';
import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { readAloudLabels } from '#lib/read-aloud/labels.ts';
import { readingControlsHtml } from '#lib/server/narration/index.ts';
import CapabilityTaxonomy from './_sections/CapabilityTaxonomy.svelte';
import ConnectInvitation from './_sections/ConnectInvitation.svelte';
import DisciplineGateways from './_sections/DisciplineGateways.svelte';
import EmergenceNarrative from './_sections/EmergenceNarrative.svelte';
import { EMERGENCE_READING, emergenceStory } from './_sections/emergence-story.ts';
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
 *
 * So is the spatial narrative between the hero and the gateways (`_sections/emergence-narrative.ts`):
 * every chapter with its still picture is in the document; the page loads the moving picture only
 * when a reader comes near it.
 */
export const load = ({ locals }) => {
	const sections = homeGateways(locals.locale);
	const story = emergenceStory(locals.locale);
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
		connect: drawn(
			render(ConnectInvitation, {
				props: {
					lead: m.home_instances_connect_lead({}, { locale: locals.locale }),
					command: `claude mcp add --transport http v10r ${SITE_ORIGIN}/api/mcp/public`,
					link: `${localizeHref('/showcases/mcp', { locale: locals.locale })}#connect`,
					linkLabel: m.home_instances_connect_link({}, { locale: locals.locale }),
				},
			}).body,
		),
		emergence: drawn(
			render(EmergenceNarrative, {
				props: {
					story,
					readAloud: drawn(
						render(ReadAloud, {
							props: { target: EMERGENCE_READING, labels: readAloudLabels(story.title, locals.locale) },
						}).body,
					),
				},
			}).body,
		),
		disciplines: drawn(render(DisciplineGateways, { props: { disciplines: sections.disciplines } }).body),
		showcases: drawn(render(ShowcaseOverview, { props: { showcases: sections.showcases } }).body),
		taxonomy: drawn(render(CapabilityTaxonomy, { props: { taxonomy: sections.taxonomy } }).body),
	};
};
