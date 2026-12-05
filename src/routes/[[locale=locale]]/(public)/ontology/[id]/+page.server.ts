import { error } from '@sveltejs/kit';
import { requestQuery } from '#lib/server/http/request-query.ts';
import { anatomyPage } from '#lib/server/patterns/atlas/anatomy-view.ts';
import { ATLAS_PERSPECTIVE_COOKIE } from '#lib/server/patterns/atlas/atlas-view.ts';
import { pageApplications } from '#lib/server/workflows/index.ts';

export const load = ({ params, url, cookies, request }) => {
	const compact =
		request.headers.get('sec-ch-ua-mobile') === '?1' || /Mobi|Android/i.test(request.headers.get('user-agent') ?? '');
	const page = anatomyPage(
		params.id,
		requestQuery(url),
		{ remembered: cookies.get(ATLAS_PERSPECTIVE_COOKIE) ?? null, compact },
		pageApplications,
	);
	if (!page)
		error(404, `No record has the id “${params.id.slice(0, 120)}”. Ids are never aliased: search the Atlas for it.`);
	return { title: `${page.anatomy.title} — Ontology Atlas`, ...page };
};
