import { assistantHandoffLinks } from '#lib/experiences/experience-address.ts';
import { classPathLabel, PRODUCT_BROWSER_EXPERIENCE } from '#lib/experiences/product-browser-experience.ts';
import { EXPERIENCES_MCP_PATH } from '#lib/server/mcp/experiences/server-card.ts';
import { experiencesRegistry, OPEN_PRODUCT_BROWSER, stateLinks } from '#lib/server/mcp/experiences/tools.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';

/**
 * The laboratory of the portable experience: everything a person needs to try the product
 * browser outside the website, for the state `?class=` names (the address is the state here too).
 */
export const load = ({ url }) => {
	const state =
		PRODUCT_BROWSER_EXPERIENCE.parseState({ classId: url.searchParams.get('class') ?? '' }) ??
		PRODUCT_BROWSER_EXPERIENCE.initialState;
	const links = stateLinks(state, url.origin);
	const endpoint = `${url.origin}${EXPERIENCES_MCP_PATH}`;
	return {
		classId: state.classId,
		classes: HEAT_PUMP_CLASSES.map((productClass) => ({
			value: productClass.id,
			label: classPathLabel(productClass.id),
		})),
		links,
		assistants: assistantHandoffLinks(links.address),
		endpoint,
		serverCard: `${endpoint}/server-card`,
		aiCatalog: `${url.origin}/.well-known/ai-catalog.json`,
		mcpCall: JSON.stringify(
			{ method: 'tools/call', params: { name: OPEN_PRODUCT_BROWSER, arguments: { address: links.address } } },
			null,
			2,
		),
		tools: experiencesRegistry(url.origin).tools.map(({ name, description }) => ({ name, description })),
	};
};
