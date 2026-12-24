import { render } from 'svelte/server';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import DisciplineGateways from '../_sections/DisciplineGateways.svelte';
import { withoutHydrationMarks } from '../_sections/discipline-slots.ts';
import { homeGateways } from '../_sections/home-gateways.ts';

export const load = ({ locals: { locale } }) => ({
	title: m.docs_section_foundation_title({}, { locale }),
	description: m.nav_foundation_description({}, { locale }),
	docsLink: localizeHref('/docs/foundation', { locale }),
	disciplines: withoutHydrationMarks(
		render(DisciplineGateways, { props: { disciplines: homeGateways(locale).disciplines } }).body,
	),
});
