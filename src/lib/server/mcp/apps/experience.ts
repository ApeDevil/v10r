/**
 * The experience MCP App: the one View a supporting host renders for `open_experience` results —
 * the reference experiences E1–E5 (static image, form, calculator, interactive SVG, WebGL), each
 * reconstructed from its state with the same contract and renderer as the website. The product
 * browser keeps its own View (`product-browser.ts`). See docs/blueprint/experiences/README.md.
 *
 * Every CSP list is empty: the View fetches nothing, everything it needs travels inside the
 * document and the state arrives with the tool result. No permission is requested; WebGL is
 * tried inside whatever sandbox the host gives and the SVG fallback is drawn when it is refused.
 */
import type { AppView } from '#mcp/tool-server.ts';
import viewDocument from './experience.view.html?raw';

export const EXPERIENCE_VIEW_URI = 'ui://v10r-experiences/experience.html';

export const EXPERIENCE_VIEW: AppView = {
	uri: EXPERIENCE_VIEW_URI,
	name: 'Portable experience',
	description:
		'A v10r portable experience inside the conversation: a picture, a form, a calculator, an interactive SVG or a WebGL scene, rebuilt from its state and reporting each change back to the conversation.',
	tool: 'open_experience',
	html: viewDocument,
	ui: {
		csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
		permissions: {},
		prefersBorder: true,
	},
};
