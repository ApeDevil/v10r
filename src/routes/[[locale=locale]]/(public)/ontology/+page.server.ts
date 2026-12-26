import { error, redirect } from '@sveltejs/kit';
import { ATLAS_ANSWERED, ATLAS_SERVER_QUERY } from '#lib/ontology/atlas-address.ts';
import { ATLAS_PERSPECTIVE_COOKIE, ATLAS_PERSPECTIVES, isStagePerspective } from '#lib/ontology/atlas-layout.ts';
import * as m from '#lib/paraglide/messages.js';
import { catalogueTerms, ONTOLOGY_VOCABULARY } from '#lib/server/doctrine-translation/index.ts';
import { admitRender, RENDER_REFUSED } from '#lib/server/http/render-budget.ts';
import { requestQuery } from '#lib/server/http/request-query.ts';
import { narrationTemplateHtml, wholeReadingHtml } from '#lib/server/narration/index.ts';
import { atlasView } from '#lib/server/patterns/atlas/atlas-view.ts';
import { ontologyCopy } from './page-copy.ts';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const load = async ({ url, cookies, request, locals, depends }) => {
	depends(ATLAS_ANSWERED);
	// A perspective the Atlas does not have is no address of its own: every made-up value would be
	// one more render of the default stage. It goes to the address without it before any render
	// is admitted.
	const query = requestQuery({ url, request }, ATLAS_SERVER_QUERY);
	const asked = query.get('perspective');
	if (asked !== null && !(ATLAS_PERSPECTIVES as readonly string[]).includes(asked)) {
		const known = new URLSearchParams(url.searchParams);
		known.delete('perspective');
		redirect(308, known.size > 0 ? `${url.pathname}?${known}` : url.pathname);
	}

	const admission = await admitRender(url, locals.user);
	if (admission === 'file') redirect(307, url.pathname);
	if (admission === 'refuse') error(503, RENDER_REFUSED);

	const remembered = cookies.get(ATLAS_PERSPECTIVE_COOKIE) ?? null;
	const view = atlasView(query, { remembered });

	// The reader's own choice of stage perspective is remembered per device, like the sidebar width.
	// Written again when unchanged: a cookie from before records became files is hidden from the
	// page's script, and choosing the perspective once more is what makes it readable.
	if (view.chosen && isStagePerspective(view.perspective))
		cookies.set(ATLAS_PERSPECTIVE_COOKIE, view.perspective, {
			path: '/',
			maxAge: ONE_YEAR,
			sameSite: 'lax',
			// A record's page is a file: its script reads this to name the stage to go back to.
			httpOnly: false,
		});

	const locale = locals.locale;
	const copy = ontologyCopy(locale);
	const terms = catalogueTerms(ONTOLOGY_VOCABULARY, locale);
	const term = (text: string) => terms[text] ?? text;
	const name = m.nav_ontology({}, { locale });
	const perspectives = view.perspectives.map((perspective) => ({
		...perspective,
		label: term(perspective.label),
		question: term(perspective.question),
	}));
	const groups = view.atlas.groups.map((group) => ({
		...group,
		title: term(group.title),
		categories: group.categories.map((category) => ({ ...category, title: term(category.title) })),
	}));
	const label = perspectives.find((perspective) => perspective.id === view.perspective)?.label;
	return {
		copy,
		terms,
		narrationTemplate: narrationTemplateHtml(locale, 'document'),
		wholeReading: wholeReadingHtml({ targets: ['atlas-intro'], mode: 'document', label: name }),
		title: `${name} — ${label}`,
		description: m.nav_discipline_summary({ name: copy.title, summary: copy.description }, { locale }),
		// The stage draws a relationship's type, ends, level and provenance; its rationale stays on the
		// server until a record is opened, which keeps a few kilobytes of prose out of every Atlas page.
		view: {
			...view,
			perspectives,
			options: { ...view.options, groups },
			atlas: { ...view.atlas, groups, relationships: view.atlas.relationships.map(({ why: _why, ...drawn }) => drawn) },
		},
	};
};
