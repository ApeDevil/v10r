/**
 * The words of the MCP 3D showcase, resolved in the build for the locale being written (as the 3D
 * hub's `spatial-copy.ts` and `/cost-efficiency`'s `page-copy.ts` do). Only `+page.server.ts` imports this:
 * the page's prose travels in its data in one language, instead of in its script in all three.
 * The component imports only the type.
 *
 * Messages with a number the browser fills keep its placeholder (`{definition}`, `{link}`,
 * `{bytes}`), and the component replaces it.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const MCP_3D = {
	breadcrumb: m.showcase_3d_mcp_breadcrumb,
	catABody: m.showcase_3d_mcp_cat_a_body,
	catATitle: m.showcase_3d_mcp_cat_a_title,
	catBBody: m.showcase_3d_mcp_cat_b_body,
	catBTitle: m.showcase_3d_mcp_cat_b_title,
	catCBody: m.showcase_3d_mcp_cat_c_body,
	catCTitle: m.showcase_3d_mcp_cat_c_title,
	catDBody: m.showcase_3d_mcp_cat_d_body,
	catDTitle: m.showcase_3d_mcp_cat_d_title,
	catEApply: m.showcase_3d_mcp_cat_e_apply,
	catEBody: m.showcase_3d_mcp_cat_e_body,
	catEIntro: m.showcase_3d_mcp_cat_e_intro,
	catEReset: m.showcase_3d_mcp_cat_e_reset,
	catETitle: m.showcase_3d_mcp_cat_e_title,
	catFBody: m.showcase_3d_mcp_cat_f_body,
	catFOpen: m.showcase_3d_mcp_cat_f_open,
	catFSizes: (_: unknown, options: { locale: Locale }) =>
		m.showcase_3d_mcp_cat_f_sizes({ definition: '{definition}', link: '{link}' }, options),
	catFTitle: m.showcase_3d_mcp_cat_f_title,
	catGBody: m.showcase_3d_mcp_cat_g_body,
	catGHosts: m.showcase_3d_mcp_cat_g_hosts,
	catGTitle: m.showcase_3d_mcp_cat_g_title,
	catGTools: m.showcase_3d_mcp_cat_g_tools,
	catHBody: m.showcase_3d_mcp_cat_h_body,
	catHTitle: m.showcase_3d_mcp_cat_h_title,
	catRBody: m.showcase_3d_mcp_cat_r_body,
	catRTitle: m.showcase_3d_mcp_cat_r_title,
	catXBody: m.showcase_3d_mcp_cat_x_body,
	catXTitle: m.showcase_3d_mcp_cat_x_title,
	categoriesHeading: m.showcase_3d_mcp_categories_heading,
	connectChatgptStatus: m.showcase_3d_mcp_connect_chatgpt_status,
	connectChatgptStep1: m.showcase_3d_mcp_connect_chatgpt_step1,
	connectChatgptStep2: m.showcase_3d_mcp_connect_chatgpt_step2,
	connectChatgptStep3: m.showcase_3d_mcp_connect_chatgpt_step3,
	connectChatgptStep4: m.showcase_3d_mcp_connect_chatgpt_step4,
	connectClaudeStatus: m.showcase_3d_mcp_connect_claude_status,
	connectClaudeStep1: m.showcase_3d_mcp_connect_claude_step1,
	connectClaudeStep2: m.showcase_3d_mcp_connect_claude_step2,
	connectCodeStep: m.showcase_3d_mcp_connect_code_step,
	connectHeading: m.showcase_3d_mcp_connect_heading,
	connectIntro: m.showcase_3d_mcp_connect_intro,
	connectRevoke: m.showcase_3d_mcp_connect_revoke,
	definitionHeading: (_: unknown, options: { locale: Locale }) =>
		m.showcase_3d_mcp_definition_heading({ bytes: '{bytes}' }, options),
	description: m.showcase_3d_mcp_description,
	scopeBody: m.showcase_3d_mcp_scope_body,
	scopeTitle: m.showcase_3d_mcp_scope_title,
	title: m.showcase_3d_mcp_title,
} satisfies Record<string, Message>;

export type Mcp3dCopy = { [Key in keyof typeof MCP_3D]: string };

export const mcp3dCopy = (locale: Locale): Mcp3dCopy =>
	Object.fromEntries(
		Object.entries(MCP_3D).map(([key, message]) => [key, (message as Message)({}, { locale })]),
	) as Record<keyof Mcp3dCopy, string>;
