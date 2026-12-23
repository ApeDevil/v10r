import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DESK_ARRANGE_ACTION_NAMES } from '#lib/desk/arrange-actions.ts';
import { TOOL_MANIFEST } from '#lib/types/ai-tools.ts';

const DRIVER_TEXT = 'connect ECONNREFUSED postgres://owner:hunter2@db.internal';

const { domainCalls, unreachable } = vi.hoisted(() => {
	const calls: { name: string; args: unknown[] }[] = [];
	return {
		domainCalls: calls,
		unreachable: (names: readonly string[]) =>
			Object.fromEntries(
				names.map((name) => [
					name,
					async (...args: unknown[]) => {
						calls.push({ name, args });
						throw new Error('connect ECONNREFUSED postgres://owner:hunter2@db.internal');
					},
				]),
			),
	};
});

vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/db/desk/queries.ts', () =>
	unreachable([
		'listFiles',
		'searchFiles',
		'getFile',
		'getSpreadsheetByFileId',
		'getMarkdownByFileId',
		'getRecordByFileId',
	]),
);
vi.mock('#lib/server/db/desk/mutations.ts', () =>
	unreachable([
		'updateSpreadsheetByFileId',
		'updateMarkdownByFileId',
		'renameFile',
		'createSpreadsheetFile',
		'createMarkdownFile',
		'deleteFile',
	]),
);
vi.mock('#lib/server/desk/file-tree.ts', () => ({
	...unreachable(['getFileTree']),
	renderFileTreeWithIndex: () => '',
}));
vi.mock('#lib/server/ai/deskbot-retrieval.ts', () => unreachable(['retrieveDeskDocs', 'attributeDeskHits']));
vi.mock('#lib/server/retrieval/index.ts', () => unreachable(['retrieve']));
vi.mock('#lib/server/search/index.ts', () => ({ ...unreachable(['searchContent']), buildSearchIndex: () => [] }));

const { createReadTools } = await import('./ai/tools/desk-read');
const { createWriteTools } = await import('./ai/tools/desk-write');
const { createCreateTools, createDeleteTools } = await import('./ai/tools/desk-create');
const { createAskTools } = await import('./ai/tools/desk-ask');
const { createProposePlanTool } = await import('./ai/tools/propose-plan');
const { createSearchDocsTool } = await import('./ai/tools/search-docs');
const { createSearchCatalogTool } = await import('./ai/tools/search-catalog');

const SESSION_USER = 'usr_session';
const FORGED_USER = 'usr_forged';
const FILE = { file_id: 'fil_1' };

const DOMAIN_TOOL_CALLS: Record<string, Record<string, unknown>> = {
	desk_list_files: { file_type: 'all', offset: 0, limit: 10 },
	desk_read_file: FILE,
	desk_file_tree: {},
	desk_search_files: { query: 'budget' },
	desk_search_knowledge: { query: 'budget' },
	desk_update_cells: { ...FILE, updates: [{ cell: 'A1', value: '1' }] },
	desk_rename_file: { ...FILE, name: 'Renamed' },
	desk_update_markdown: { ...FILE, content: '# New' },
	desk_edit_markdown: { ...FILE, edits: [{ find: 'a', replace: 'b' }] },
	desk_create_spreadsheet: { name: 'Sheet', cells: [] },
	desk_create_markdown: { name: 'Note', content: '# Note' },
	desk_delete_file: FILE,
	desk_propose_plan: {
		goal: 'Tidy up',
		steps: [
			{
				action: 'Rename the file',
				tool: 'desk_rename_file',
				rationale: 'A clearer name',
				args: { ...FILE, name: 'Renamed' },
			},
		],
	},
	search_project_docs: { query: 'how does the core work' },
	search_catalog: { query: 'button' },
};

const TOOLS_WITHOUT_A_FAILING_DOMAIN_CALL = [
	'search_pattern_library',
	'render_surface',
	'delegate_architecture_review',
	'desk_get_open_panels',
	...DESK_ARRANGE_ACTION_NAMES,
];

const SYSTEM_OWNED_TOOLS = ['search_project_docs', 'search_catalog'];

const KNOWN_THROWING_TOOLS: readonly string[] = ['desk_propose_plan'];

type Executable = { inputSchema: unknown; execute?: (input: never, options: never) => unknown };

const tools: Record<string, Executable> = {
	...createReadTools(SESSION_USER),
	...createWriteTools(SESSION_USER),
	...createCreateTools(SESSION_USER),
	...createDeleteTools(SESSION_USER),
	...createAskTools(SESSION_USER),
	...createProposePlanTool(SESSION_USER),
	...createSearchDocsTool('en', undefined, { budgetId: SESSION_USER } as never),
	...createSearchCatalogTool('en', null),
};

const callOptions = {
	toolCallId: 'call_1',
	messages: [],
	abortSignal: new AbortController().signal,
	context: {},
} as never;

const call = async (name: string, input: Record<string, unknown>) => tools[name].execute?.(input as never, callOptions);

beforeEach(() => {
	domainCalls.length = 0;
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('multi-client core: the AI tool adapter', () => {
	it('every manifest tool is either exercised below or named as calling no domain that can fail', () => {
		expect([...Object.keys(DOMAIN_TOOL_CALLS), ...TOOLS_WITHOUT_A_FAILING_DOMAIN_CALL].sort()).toEqual(
			TOOL_MANIFEST.map((descriptor) => descriptor.name).sort(),
		);
	});

	it('returns a failing domain call as an error the model can read, without the driver text', async () => {
		const threw: string[] = [];
		for (const [name, input] of Object.entries(DOMAIN_TOOL_CALLS)) {
			domainCalls.length = 0;
			let result: unknown;
			try {
				result = await call(name, input);
			} catch {
				threw.push(name);
			}
			expect(domainCalls.length, `${name} reached its domain`).toBeGreaterThan(0);
			if (threw.includes(name)) continue;
			expect(result, name).toMatchObject({ error: expect.any(String) });
			expect(JSON.stringify(result), name).not.toContain(DRIVER_TEXT);
		}
		expect(threw, 'a tool that throws hands the model the raw error text: return { error } instead').toEqual(
			KNOWN_THROWING_TOOLS,
		);
	});

	it('acts as the user its factory captured, whatever identity the model writes into the input', async () => {
		const forged = { userId: FORGED_USER, user_id: FORGED_USER, ownerId: FORGED_USER };
		for (const [name, input] of Object.entries(DOMAIN_TOOL_CALLS)) {
			if (SYSTEM_OWNED_TOOLS.includes(name)) continue;
			domainCalls.length = 0;
			await call(name, { ...input, ...forged }).catch(() => undefined);
			expect(domainCalls.length, `${name} reached its domain`).toBeGreaterThan(0);
			for (const { args } of domainCalls) {
				expect(args, name).toContain(SESSION_USER);
				expect(JSON.stringify(args), name).not.toContain(FORGED_USER);
			}
		}
	});
});
