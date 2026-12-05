import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import { isStagePerspective } from '#lib/ontology/atlas-layout.ts';
import { requestQuery } from '#lib/server/http/request-query.ts';
import { ATLAS_PERSPECTIVE_COOKIE, atlasView } from '#lib/server/patterns/atlas/atlas-view.ts';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const load = ({ url, cookies, request }) => {
	const remembered = cookies.get(ATLAS_PERSPECTIVE_COOKIE) ?? null;
	// A phone's first perspective is the Plate; the request is all the server knows of the screen.
	const compact =
		request.headers.get('sec-ch-ua-mobile') === '?1' || /Mobi|Android/i.test(request.headers.get('user-agent') ?? '');
	const query = requestQuery(url);
	const view = atlasView(query, { remembered, compact });

	// Anatomy with a record chosen is that record's own address.
	if (view.perspective === 'anatomy' && view.selected)
		redirect(
			307,
			localizeHref(anatomyHref(view.selected.id, { from: view.stage, ...view.filters, rel: query.getAll('rel') })),
		);

	// The reader's own choice of stage perspective is remembered per device, like the sidebar width.
	if (view.chosen && isStagePerspective(view.perspective) && view.perspective !== remembered)
		cookies.set(ATLAS_PERSPECTIVE_COOKIE, view.perspective, {
			path: '/',
			maxAge: ONE_YEAR,
			sameSite: 'lax',
			httpOnly: true,
		});

	const label = view.perspectives.find((perspective) => perspective.id === view.perspective)?.label;
	return {
		title: view.selected ? `${view.selected.title} — Ontology Atlas` : `Ontology Atlas — ${label}`,
		// The stage draws a relationship's type, ends, level and provenance; its rationale stays on the
		// server until a record is opened, which keeps a few kilobytes of prose out of every Atlas page.
		view: {
			...view,
			atlas: { ...view.atlas, relationships: view.atlas.relationships.map(({ why: _why, ...drawn }) => drawn) },
		},
	};
};
