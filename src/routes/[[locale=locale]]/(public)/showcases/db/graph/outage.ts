import * as m from '#lib/paraglide/messages.js';

export const graphOutage = () => ({
	title: m.showcase_db_graph_unavailable_title(),
	description: m.showcase_db_graph_unavailable_desc(),
});
