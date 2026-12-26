import type { Locale } from '#lib/i18n/index.ts';
import {
	CODEX_SETTINGS,
	CONNECT_COMMAND,
	PATTERN_LIBRARY_ENDPOINT,
	VS_CODE_SETTINGS,
} from '#lib/mcp/pattern-library-connection.ts';
import * as m from '#lib/paraglide/messages.js';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { REGISTRY_QUERIES } from '#patterns/query.ts';

const EXAMPLE_QUERY = 'show a short message after saving';

function startCopy(locale: Locale) {
	const opts = { locale };
	return {
		title: m.agent_start_title({}, opts),
		lead: m.agent_start_lead({}, opts),
		home: m.nav_home({}, opts),
		copy: m.composites_copy_block_copy({}, opts),
		copied: m.composites_copy_block_copied({}, opts),
		connectTitle: m.agent_start_connect_title({}, opts),
		connectTools: m.agent_start_connect_tools({}, opts),
		tools: [
			{ id: 'claude-code', name: 'Claude Code', note: m.agent_start_claude_note({}, opts), text: CONNECT_COMMAND },
			{ id: 'codex', name: 'Codex', note: m.agent_start_codex_note({}, opts), text: CODEX_SETTINGS },
			{ id: 'vs-code', name: 'VS Code', note: m.agent_start_vscode_note({}, opts), text: VS_CODE_SETTINGS },
			{
				id: 'other',
				name: m.agent_start_other_name({}, opts),
				note: m.agent_start_other_note({}, opts),
				text: PATTERN_LIBRARY_ENDPOINT,
			},
		],
		askTitle: m.agent_start_ask_title({}, opts),
		askLead: m.agent_start_ask_lead({}, opts),
		prompts: [
			m.agent_start_ask_upload({}, opts),
			m.agent_start_ask_signin({}, opts),
			m.agent_start_ask_message({}, opts),
		],
		answerTitle: m.agent_start_answer_title({}, opts),
		answerLead: m.agent_start_answer_lead({ query: EXAMPLE_QUERY }, opts),
		details: m.agent_start_details({}, opts),
		browse: m.agent_start_browse({}, opts),
	};
}

export const load = ({ locals: { locale } }) => {
	const copy = startCopy(locale);
	return {
		title: copy.title,
		copy,
		answer: REGISTRY_QUERIES.search_patterns(REGISTRY, { query: EXAMPLE_QUERY }).text,
	};
};
