import { error, redirect } from '@sveltejs/kit';
import { baseLocale, locales, localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref, atlasHref } from '#lib/ontology/atlas-address.ts';
import { admitRender, RENDER_REFUSED } from '#lib/server/http/render-budget.ts';
import { requestQuery } from '#lib/server/http/request-query.ts';

/**
 * The Pattern Explorer moved into the Ontology Atlas. This address stays, permanently redirected,
 * because pattern pages, agent skills and the MCP App link to it: a selected record opens its
 * Anatomy with the same Explorer perspective and conditions; without one, the Atlas opens with the
 * same search and filters. The bare address is prerendered in every language, so the routing
 * table answers its redirect; an address with a query is rendered.
 */
export const entries = () => locales.map((locale) => ({ locale: locale === baseLocale ? undefined : locale }));

export const load = async ({ url, request, locals }) => {
	const admission = await admitRender(url, locals.user);
	if (admission === 'file') redirect(307, url.pathname);
	if (admission === 'refuse') error(503, RENDER_REFUSED);

	const params = requestQuery({ url, request });
	const narrowing = {
		q: params.get('q'),
		kind: params.get('kind'),
		maturity: params.get('maturity'),
		group: params.get('group'),
	};
	const id = params.get('id');
	redirect(
		308,
		localizeHref(
			id
				? anatomyHref(id, { view: params.get('view'), cond: params.getAll('cond'), ...narrowing })
				: atlasHref(narrowing),
		),
	);
};
