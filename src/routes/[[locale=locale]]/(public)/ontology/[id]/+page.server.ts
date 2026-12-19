import { error, redirect } from '@sveltejs/kit';
import { ATLAS_PERSPECTIVE_COOKIE } from '#lib/ontology/atlas-layout.ts';
import { admitRender, RENDER_REFUSED } from '#lib/server/http/render-budget.ts';
import { requestQuery } from '#lib/server/http/request-query.ts';
import { anatomyPage } from '#lib/server/patterns/atlas/anatomy-view.ts';
import { pageApplications } from '#lib/server/workflows/index.ts';

/** The Explorer's address with the conditions the server was asked to settle, and no others. */
function settledQuery(asked: URLSearchParams): URLSearchParams {
	const query = new URLSearchParams(asked);
	query.delete('cond');
	query.delete('settle');
	for (const condition of asked.getAll('settle')) query.append('cond', condition);
	return query;
}

export const load = async ({ params, url, cookies, request, locals }) => {
	const admission = await admitRender(url, locals.user);
	if (admission === 'file') redirect(307, url.pathname);
	if (admission === 'refuse') error(503, RENDER_REFUSED);

	const compact =
		request.headers.get('sec-ch-ua-mobile') === '?1' || /Mobi|Android/i.test(request.headers.get('user-agent') ?? '');
	const page = anatomyPage(
		params.id,
		settledQuery(requestQuery({ url, request })),
		{ remembered: cookies.get(ATLAS_PERSPECTIVE_COOKIE) ?? null, compact },
		pageApplications,
	);
	if (!page)
		error(404, `No record has the id “${params.id.slice(0, 120)}”. Ids are never aliased: search the Atlas for it.`);
	return { title: `${page.anatomy.title} — Ontology Atlas`, ...page };
};
