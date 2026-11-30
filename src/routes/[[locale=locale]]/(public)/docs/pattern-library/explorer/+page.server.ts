import { explorerView } from '#lib/server/patterns/explorer-view.ts';
import { pageApplications } from '#lib/server/workflows/index.ts';

export const load = ({ url }) => {
	const view = explorerView(url.searchParams, undefined, pageApplications);
	return {
		title: view.focus ? `${view.focus.focus.title} — Pattern Explorer` : 'Pattern Explorer — Docs',
		view,
	};
};
