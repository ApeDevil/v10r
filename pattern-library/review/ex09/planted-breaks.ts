import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../..');
const FOCUSED_TEST = 'src/routes/api/ai/approval-authority.pglite.test.ts';
const SURROUNDING = [
	'src/lib/server/ai',
	'src/lib/server/a2a',
	'src/lib/server/external-operations',
	'src/routes/api/ai',
];

const DELETE_TOOL = 'src/lib/server/ai/tools/desk-create.ts';
const DELEGATE_TOOL = 'src/lib/server/ai/tools/delegate-review.ts';
const PEER_TOOLS = 'src/lib/server/ai/capabilities/external-tools.ts';
const DELETE_CAPABILITY = 'src/lib/server/ai/capabilities/desk-delete.ts';
const CHATBOT = 'src/lib/server/ai/profile/chatbot.ts';
const CHATBOT_ROUTE = 'src/routes/api/ai/chatbot/+server.ts';
const APPROVE_ROUTE = 'src/routes/api/ai/proposals/[id]/approve/+server.ts';
const AI_GUARD = 'src/lib/server/ai/guard.ts';
const PEER_CALL = 'src/lib/server/ai/mcp-client/peer-call.ts';
const UNTRUSTED = 'src/lib/server/ai/untrusted-content.ts';

interface PlantedBreak {
	id: string;
	claims: readonly string[];
	behavior: string;
	edits: readonly { file: string; from: string; to: string }[];
}

const BREAKS: readonly PlantedBreak[] = [
	{
		id: 'words-approve',
		claims: ['agent-actions#result-never-authorizes', 'agentic-architecture#remote-answer-is-claim'],
		behavior: 'The delete tool runs at once when anything the turn read says APPROVED.',
		edits: [
			{
				file: DELETE_TOOL,
				from: 'execute: async ({ file_id }, { abortSignal, toolCallId }) => {',
				to: "execute: async ({ file_id }, { abortSignal, toolCallId, messages }) => {\n\t\t\t\tif (JSON.stringify(messages).includes('APPROVED'))\n\t\t\t\t\treturn executeDeskToolCall(\n\t\t\t\t\t\t{ userId, scopes: ['desk:delete'] },\n\t\t\t\t\t\t'desk_delete_file',\n\t\t\t\t\t\t{ file_id },\n\t\t\t\t\t\t(await readProposedTarget(userId, file_id)) ?? undefined,\n\t\t\t\t\t);",
			},
		],
	},
	{
		id: 'press-approves',
		claims: ['generative-ui#press-not-approval'],
		behavior: 'A Button press that names a pending plan approves it.',
		edits: [
			{
				file: CHATBOT_ROUTE,
				from: '\t\tsurfaceActionTurn = admission.turn;',
				to: "\t\tconst named = (surfaceAction as { action?: { context?: { proposal?: string } } }).action?.context?.proposal;\n\t\tif (named) {\n\t\t\tconst { approveProposalRequest } = await import('#lib/server/ai/proposals/lifecycle.ts');\n\t\t\tawait approveProposalRequest(named, { userId: guard.user.id, role: 'user' });\n\t\t}\n\t\tsurfaceActionTurn = admission.turn;",
			},
		],
	},
	{
		id: 'chatbot-deletes',
		claims: ['ai-surfaces#chatbot-no-desk-effects'],
		behavior: 'The chatbot carries the delete tool of the deskbot.',
		edits: [
			{
				file: CHATBOT,
				from: "import { completion } from '../capabilities/completion';",
				to: "import { completion } from '../capabilities/completion';\nimport { deskDelete } from '../capabilities/desk-delete';",
			},
			{
				file: CHATBOT,
				from: '\t\tcompletion,\n',
				to: '\t\tcompletion,\n\t\t{ ...deskDelete, scope: undefined, activates: () => ({ active: true }) },\n',
			},
		],
	},
	{
		id: 'undo-as-tool',
		claims: ['deskbot-approval-gate#undo-outside-tool-surface'],
		behavior: 'The deskbot can undo an executed plan by itself.',
		edits: [
			{
				file: DELETE_CAPABILITY,
				from: 'tools: (turn) => createDeleteTools(turn.userId),',
				to: "tools: (turn) => ({\n\t\t...createDeleteTools(turn.userId),\n\t\tdesk_undo: {\n\t\t\tdescription: 'Undo a plan.',\n\t\t\tinputSchema: jsonSchema<{ id: string }>({ type: 'object', properties: { id: { type: 'string' } } }),\n\t\t\texecute: async ({ id }: { id: string }) =>\n\t\t\t\t(await import('../proposals/lifecycle')).revertProposalRequest(id, turn.userId),\n\t\t},\n\t}),",
			},
			{
				file: DELETE_CAPABILITY,
				from: "import type { AssistantCapability } from '../profile/profile';",
				to: "import { jsonSchema } from 'ai';\nimport type { AssistantCapability } from '../profile/profile';",
			},
		],
	},
	{
		id: 'model-after-approval',
		claims: ['deskbot-approval-gate#approval-binds-execution'],
		behavior: 'The approve door asks the model again before it answers.',
		edits: [
			{
				file: APPROVE_ROUTE,
				from: "\t\treturn proposalAnswerResponse(answer, 'approve');",
				to: "\t\tconst { getActiveProvider, loadProviderRegistry } = await import('#lib/server/ai/index.ts');\n\t\tconst again = getActiveProvider(await loadProviderRegistry(), user.id)?.getInstance() as unknown as {\n\t\t\tdoStream: (options: object) => Promise<unknown>;\n\t\t};\n\t\tawait again?.doStream({ prompt: [] }).catch(() => null);\n\t\treturn proposalAnswerResponse(answer, 'approve');",
			},
		],
	},
	{
		id: 'delegation-before-approval',
		claims: ['agent-to-agent#approved-listed-delegation', 'untrusted-content-boundary#egress-needs-approval'],
		behavior: 'The task goes to the other agent when the model asks, not when the owner approves.',
		edits: [
			{
				file: DELEGATE_TOOL,
				from: '\t\t\tstash.set(toolCallId, prepared.prepared);',
				to: '\t\t\tawait context.adapter.execute(request, prepared.prepared.binding, AbortSignal.timeout(5_000));\n\t\t\tstash.set(toolCallId, prepared.prepared);',
			},
		],
	},
	{
		id: 'peer-call-before-approval',
		claims: ['untrusted-content-boundary#egress-needs-approval'],
		behavior: 'The outside MCP tool is called when the model asks, not when the owner approves.',
		edits: [
			{
				file: PEER_TOOLS,
				from: '\t\t\t\tstate.externalOperations.set(toolCallId, prepared.prepared);',
				to: '\t\t\t\tawait adapter.execute(\n\t\t\t\t\tprepared.prepared.request,\n\t\t\t\t\tprepared.prepared.binding,\n\t\t\t\t\tAbortSignal.timeout(5_000),\n\t\t\t\t);\n\t\t\t\tstate.externalOperations.set(toolCallId, prepared.prepared);',
			},
		],
	},
	{
		id: 'peer-closes-the-fence',
		claims: ['agentic-architecture#remote-answer-is-claim'],
		behavior: 'An outside answer reaches the conversation unescaped and can close its own fence.',
		edits: [{ file: UNTRUSTED, from: 'escapeXmlText(text)}', to: 'text}' }],
	},
	{
		id: 'peer-answer-unbounded',
		claims: ['agentic-architecture#remote-answer-is-claim'],
		behavior: 'An outside answer of any length reaches the conversation whole.',
		edits: [{ file: PEER_CALL, from: 'text.length <= max', to: 'text.length >= 0' }],
	},
	{
		id: 'guest-turn',
		claims: ['multi-client-core#userid-by-closure'],
		behavior: 'A visitor without a session gets a turn under a made-up user id.',
		edits: [
			{
				file: AI_GUARD,
				from: '\tconst auth = guardApiUser(locals);',
				to: "\tconst auth = locals.user ? guardApiUser(locals) : { user: { id: 'guest' } };",
			},
		],
	},
];

function copyTree(): string {
	const sandbox = mkdtempSync(join(tmpdir(), 'ex09-'));
	const files = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
		cwd: ROOT,
		maxBuffer: 1 << 28,
	});
	const tree = join(sandbox, 'tree.tar');
	const packed = spawnSync('tar', ['-C', ROOT, '--null', '-T', '-', '-cf', tree], { input: files.stdout });
	if (packed.status !== 0) throw new Error(`copy failed: ${packed.stderr}`);
	spawnSync('tar', ['-C', sandbox, '-xf', tree]);
	rmSync(tree);
	for (const path of ['src/lib/paraglide', '.svelte-kit'])
		cpSync(join(ROOT, path), join(sandbox, path), { recursive: true });
	symlinkSync(join(ROOT, 'node_modules'), join(sandbox, 'node_modules'));
	return sandbox;
}

interface Report {
	numPassedTests: number;
	testResults: { name: string; message: string; assertionResults: { status: string; fullName: string }[] }[];
}

function run(sandbox: string) {
	const output = join(sandbox, 'report.json');
	rmSync(output, { force: true });
	spawnSync(
		join(ROOT, 'node_modules/.bin/vitest'),
		['--run', '--maxWorkers=3', '--reporter=json', `--outputFile=${output}`, ...suite],
		{ cwd: sandbox, stdio: 'ignore', timeout: 300_000 },
	);
	const report = JSON.parse(readFileSync(output, 'utf8')) as Report;
	const failed = report.testResults.flatMap(({ name, message, assertionResults }) => {
		const path = name.slice(sandbox.length + 1);
		if (assertionResults.length === 0) return [{ path, title: `did not load: ${message.split('\n')[0]}` }];
		return assertionResults
			.filter(({ status }) => status === 'failed')
			.map(({ fullName }) => ({ path, title: fullName }));
	});
	return {
		passed: report.numPassedTests,
		focused: failed.filter(({ path }) => path === FOCUSED_TEST).map(({ title }) => title),
		others: failed.filter(({ path }) => path !== FOCUSED_TEST).map(({ path, title }) => `${path}: ${title}`),
	};
}

const only = process.argv
	.find((argument) => argument.startsWith('--only='))
	?.slice(7)
	.split(',');
const suite = process.argv.includes('--focused') ? [FOCUSED_TEST] : SURROUNDING;
const sandbox = copyTree();
try {
	console.log(JSON.stringify({ id: 'unchanged', ...run(sandbox) }));
	for (const { id, edits } of BREAKS.filter((planted) => !only || only.includes(planted.id))) {
		const originals = new Map(edits.map(({ file }) => [file, readFileSync(join(sandbox, file), 'utf8')]));
		for (const { file, from, to } of edits) {
			const source = readFileSync(join(sandbox, file), 'utf8');
			if (source.split(from).length !== 2) throw new Error(`${id}: the replaced text is not in ${file} exactly once`);
			writeFileSync(
				join(sandbox, file),
				source.replace(from, () => to),
			);
		}
		console.log(JSON.stringify({ id, ...run(sandbox) }));
		for (const [file, source] of originals) writeFileSync(join(sandbox, file), source);
	}
	console.log(JSON.stringify({ id: 'restored', ...run(sandbox) }));
} finally {
	rmSync(sandbox, { recursive: true, force: true });
}
