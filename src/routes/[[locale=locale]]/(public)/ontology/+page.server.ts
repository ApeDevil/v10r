import { error, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import { ATLAS_PERSPECTIVE_COOKIE, ATLAS_PERSPECTIVES, isStagePerspective } from '#lib/ontology/atlas-layout.ts';
import { admitRender, RENDER_REFUSED } from '#lib/server/http/render-budget.ts';
import { requestQuery } from '#lib/server/http/request-query.ts';
import { atlasView } from '#lib/server/patterns/atlas/atlas-view.ts';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const load = async ({ url, cookies, request, locals }) => {
	// A perspective the Atlas does not have is no address of its own: every made-up value would be
	// one more render of the default stage. It goes to the address without it before any render
	// is admitted.
	const query = requestQuery({ url, request });
	const asked = query.get('perspective');
	if (asked !== null && !(ATLAS_PERSPECTIVES as readonly string[]).includes(asked)) {
		const known = new URLSearchParams(query);
		known.delete('perspective');
		redirect(308, known.size > 0 ? `${url.pathname}?${known}` : url.pathname);
	}

	const admission = await admitRender(url, Boolean(locals.user));
	if (admission === 'file') redirect(307, url.pathname);
	if (admission === 'refuse') error(503, RENDER_REFUSED);

	const remembered = cookies.get(ATLAS_PERSPECTIVE_COOKIE) ?? null;
	// A phone's first perspective is the Plate; the request is all the server knows of the screen.
	const compact =
		request.headers.get('sec-ch-ua-mobile') === '?1' || /Mobi|Android/i.test(request.headers.get('user-agent') ?? '');
	const view = atlasView(query, { remembered, compact });

	// Anatomy with a record chosen is that record's own address.
	if (view.perspective === 'anatomy' && view.selected)
		redirect(
			307,
			localizeHref(anatomyHref(view.selected.id, { from: view.stage, ...view.filters, rel: query.getAll('rel') })),
		);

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

	const label = view.perspectives.find((perspective) => perspective.id === view.perspective)?.label;
	return {
		title: view.selected ? `${view.selected.title} — Ontology Atlas` : `Ontology Atlas — ${label}`,
		description:
			'Every pattern, principle and workflow of Velociraptor, and how they build on, contain, specialise and reference one another. One ontology, five perspectives: choose the drawing that answers your question, then open any record.',
		// The stage draws a relationship's type, ends, level and provenance; its rationale stays on the
		// server until a record is opened, which keeps a few kilobytes of prose out of every Atlas page.
		view: {
			...view,
			atlas: { ...view.atlas, relationships: view.atlas.relationships.map(({ why: _why, ...drawn }) => drawn) },
		},
	};
};
