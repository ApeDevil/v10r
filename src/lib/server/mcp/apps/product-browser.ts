/**
 * The Product Browser MCP App: the View a supporting host renders for the experiences MCP's
 * `open_product_browser` results (SEP-1865). Namespaced `ui://v10r-experiences/…` so it can never
 * be mistaken for a Pattern MCP or MCP 3D resource. See docs/blueprint/experiences/README.md.
 *
 * Every CSP list is empty: the View fetches nothing — the hierarchy, the glyph library, the 3D
 * experience package (experience.json, glyphs.glb) and both renderers travel inside the document, and the state arrives with the tool result. Leaving for
 * the website is a host `ui/open-link`, which the host may confirm with the person.
 */
import { SITE_ORIGIN } from '#lib/experiences/experience-address.ts';
import type { AppView } from '#mcp/tool-server.ts';
import viewDocument from './product-browser.view.html?raw';

export const PRODUCT_BROWSER_VIEW_URI = 'ui://v10r-experiences/product-browser.html';

export const PRODUCT_BROWSER_VIEW: AppView = {
	uri: PRODUCT_BROWSER_VIEW_URI,
	name: '3D Product Browser',
	description:
		'The v10r 3D Product Browser: navigate an illustrative heat-pump hierarchy through functional glyphs that unfold into their kinds, the same picture as on v10r.dev.',
	tool: 'open_product_browser',
	html: viewDocument,
	ui: {
		csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
		// The site's own origin: ChatGPT requires a widget domain for a submitted app (C3D-04, #62).
		domain: SITE_ORIGIN,
		permissions: {},
		prefersBorder: true,
	},
};
