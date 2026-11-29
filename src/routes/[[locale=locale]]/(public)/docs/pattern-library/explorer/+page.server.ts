import { explorerView } from '#lib/server/patterns/explorer-view.ts';

export const load = ({ url }) => {
	const view = explorerView(url.searchParams);
	return {
		title: view.focus ? `${view.focus.focus.title} — Pattern Explorer` : 'Pattern Explorer — Docs',
		view,
	};
};
