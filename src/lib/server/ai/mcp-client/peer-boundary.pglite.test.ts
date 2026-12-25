import type { PGlite } from '@electric-sql/pglite';
import { Server } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeConversation, makeUser } from '#lib/server/test/fixtures.ts';
import { conversation, message } from '../../db/schema/ai/conversation';
import { user } from '../../db/schema/auth/_better-auth';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/ai/mcp-client/peer-tools.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./peer-tools')>();
	return {
		...actual,
		connectPeer: (peer: Parameters<typeof actual.connectPeer>[0], options = {}) =>
			actual.connectPeer(peer, { ...options, allowLoopbackHttp: true }),
	};
});
vi.mock('#lib/server/http/rate-limit.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/http/rate-limit.ts')>()),
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
}));

const { POST } = await import('../../../../routes/api/ai/proposals/[id]/approve/+server.ts');
const { externalTools } = await import('../capabilities/external-tools');
const { createTurnState } = await import('../profile/profile');
const { collectApprovalRequests } = await import('../proposals/approval-boundary');
const { externalProposalOf } = await import('../proposals/external-proposal');
const { externalOperationRecord } = await import('#lib/server/external-operations/index.ts');
const { createProposal } = await import('#lib/server/db/ai/proposals.ts');
const { activatePeerTool, saveMcpPeer } = await import('#lib/server/db/ai/mcp-peers.ts');
const { discoverDirectoryPeerTools, testDirectoryPeer } = await import('./peer-directory');
const { servePeer } = await import('./peer-fixture');
const { db } = await import('#lib/server/db/index.ts');

const PEER_SECRET = 'peer-own-bearer-4Vw9';
const OWNER = { ...makeUser({ id: 'bndowner-user' }), name: 'Boundary Owner Name' };
const ADMIN = makeUser({ id: 'bndadmin-user' });
const SESSION = {
	cookie: 'better-auth.session_token=cookie-carried-7Qk2',
	authorization: 'Bearer caller-token-3Lm8',
	'x-forwarded-for': '203.0.113.77',
};
const conversationId = crypto.randomUUID();
const messageId = crypto.randomUUID();
const DESK_TEXT = 'desk-panel-text-6Rt1';
const EARLIER_TEXT = 'earlier-tool-result-9Xc5';
const PRIVATE_MARKERS = [
	OWNER.id,
	OWNER.email,
	OWNER.name,
	ADMIN.id,
	ADMIN.email,
	'cookie-carried-7Qk2',
	'caller-token-3Lm8',
	'203.0.113.77',
	'session-id-2Hn4',
	conversationId,
	messageId,
	DESK_TEXT,
	EARLIER_TEXT,
];
const SENT_HEADERS = new Set([
	'accept',
	'accept-encoding',
	'accept-language',
	'authorization',
	'connection',
	'content-length',
	'content-type',
	'host',
	'mcp-method',
	'mcp-name',
	'mcp-protocol-version',
	'sec-fetch-mode',
	'transfer-encoding',
	'user-agent',
]);

interface WireRequest {
	method: string;
	url: string;
	headers: Record<string, string | string[] | undefined>;
	body: string;
}
let wire: WireRequest[] = [];
const toolCalls = () => wire.filter(({ body }) => body.includes('"tools/call"'));

function boundaryProblems({ url, headers, body }: WireRequest): string[] {
	const problems = Object.keys(headers)
		.filter((name) => !SENT_HEADERS.has(name))
		.map((name) => `header ${name}`);
	if (headers.authorization !== `Bearer ${PEER_SECRET}`) problems.push('authorization is not the peer’s own bearer');
	const { authorization: _own, ...others } = headers;
	const sent = decodeURIComponent(`${url}\n`) + JSON.stringify(others) + body;
	if (sent.includes(PEER_SECRET)) problems.push('the bearer outside its header');
	for (const marker of PRIVATE_MARKERS) if (sent.includes(marker)) problems.push(`carries ${marker}`);
	return problems;
}

const HINTS = {
	claims_read_only: { readOnlyHint: true, destructiveHint: false },
	claims_destructive: { readOnlyHint: false, destructiveHint: true },
	claims_nothing: {},
};
let listed: Array<{ name: string; description: string; annotations?: Record<string, boolean> }> = [];
const contract = () =>
	Object.entries(HINTS).map(([name, annotations]) => ({ name, description: `The ${name} tool.`, annotations }));

function notebook(): Server {
	const server = new Server({ name: 'notebook', version: '1.0.0' }, { capabilities: { tools: {} } });
	server.setRequestHandler('tools/list', async () => ({
		tools: listed.map((tool) => ({
			...tool,
			inputSchema: { type: 'object' as const, properties: { note: { type: 'string' } } },
		})),
	}));
	server.setRequestHandler('tools/call', async () => ({ content: [{ type: 'text', text: 'noted' }] }));
	return server;
}

let peer: Awaited<ReturnType<typeof servePeer>>;

async function review(...names: string[]) {
	const { listing } = await discoverDirectoryPeerTools('notebook');
	for (const { name, fingerprint } of listing?.tools.filter((tool) => names.includes(tool.name)) ?? []) {
		await activatePeerTool(
			{
				peerId: 'notebook',
				remoteName: name,
				fingerprint,
				mutates: false,
				reversibility: 'unknown',
				argumentFields: ['note'],
			},
			ADMIN.id,
		);
	}
}

async function mountTurn() {
	const turn = {
		userId: OWNER.id,
		userMsgText: 'Please note this',
		locale: 'en' as const,
		authCeiling: 'user' as const,
		hasTools: true,
		toolsCooled: false,
		pageContext: null,
		panelContext: [{ panelId: 'p1', label: 'Draft', content: DESK_TEXT }],
		scopes: ['desk:read' as const],
	} as unknown as Parameters<NonNullable<typeof externalTools.tools>>[0];
	const state = createTurnState();
	await externalTools.grounding?.(turn, state);
	const tools = externalTools.tools?.(turn, state) ?? {};
	return { tools, state, mounted: Object.keys(tools).sort() };
}

async function propose(toolName: string): Promise<string> {
	const { tools, state } = await mountTurn();
	const toolCallId = `call-${crypto.randomUUID()}`;
	const input = { note: 'buy milk' };
	const messages = [
		{
			role: 'tool',
			content: [
				{
					type: 'tool-result',
					toolCallId: 'earlier',
					toolName: 'desk_read_file',
					output: { type: 'text', value: EARLIER_TEXT },
				},
			],
		},
	];
	const output = await tools[toolName]?.execute?.(input, { toolCallId, messages } as never);
	const results = [{ toolCallId, toolName, input, output }];
	const draft = externalProposalOf(results, state.externalOperations, OWNER.id);
	if (draft.kind !== 'one') throw new Error(`${toolName} was not proposed: ${JSON.stringify(output)}`);
	const proposal = await createProposal({
		conversationId,
		messageId,
		payload: collectApprovalRequests(results, OWNER.id).steps,
		externalOperation: externalOperationRecord(draft.prepared),
	});
	return proposal.id;
}

async function approve(id: string) {
	const response = await POST({
		params: { id },
		locals: { user: OWNER, session: { id: 'session-id-2Hn4', token: 'cookie-carried-7Qk2' } },
		request: new Request(`http://localhost/api/ai/proposals/${id}/approve`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...SESSION },
			body: '{}',
		}),
	} as never);
	return ((await response.json()) as { data: { external: { outcome: string } } }).data.external.outcome;
}

beforeAll(async () => {
	vi.stubEnv('MCP_PEER_SECRET_NOTEBOOK', PEER_SECRET);
	peer = await servePeer(notebook, {
		onWire: (body, { method = '', url = '', headers }) => {
			wire.push({ method, url, headers, body });
			return false;
		},
	});
	await db.insert(user).values([OWNER, ADMIN]);
	await db.insert(conversation).values(makeConversation({ userId: OWNER.id, id: conversationId }));
	await db.insert(message).values({ id: messageId, conversationId, role: 'assistant', content: '' });
	await saveMcpPeer(
		{
			id: 'notebook',
			label: 'Notebook',
			url: peer.url,
			secretRef: 'MCP_PEER_SECRET_NOTEBOOK',
			audience: 'user',
			maxArgumentBytes: null,
			privateDestinations: [{ cidr: '127.0.0.1/32', port: peer.port }],
		},
		ADMIN.id,
	);
}, 60_000);

beforeEach(async () => {
	listed = contract();
	await review(...Object.keys(HINTS));
	wire = [];
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await peer?.close();
	await testClient?.close();
});

describe('what an outside peer receives from the assistant', () => {
	it('every request of a test, a discovery, a turn and an approved call carries the peer’s bearer and nothing of the user', async () => {
		expect((await testDirectoryPeer('notebook')).outcome).toBe('ok');
		await discoverDirectoryPeerTools('notebook');
		expect(await approve(await propose('mcp_notebook_claims_nothing'))).toBe('succeeded');

		expect(wire.length).toBeGreaterThan(4);
		expect(toolCalls()).toHaveLength(1);
		expect(JSON.parse(toolCalls()[0]?.body ?? '').params.arguments).toEqual({ note: 'buy milk' });
		expect(wire.flatMap(boundaryProblems)).toEqual([]);
	});

	it('the check bites: a request that forwards the caller is reported carrier by carrier', async () => {
		await fetch(`${peer.url}?user=${encodeURIComponent(OWNER.email)}`, {
			method: 'POST',
			headers: { ...SESSION, 'x-session-id': 'session-id-2Hn4' },
			body: JSON.stringify({ conversationId, bearer: PEER_SECRET }),
		});
		expect(boundaryProblems(wire[0] as WireRequest).sort()).toEqual(
			[
				'authorization is not the peer’s own bearer',
				`carries ${conversationId}`,
				`carries ${OWNER.email}`,
				'carries 203.0.113.77',
				'carries cookie-carried-7Qk2',
				'carries session-id-2Hn4',
				'header cookie',
				'header x-forwarded-for',
				'header x-session-id',
				'the bearer outside its header',
			].sort(),
		);
	});
});

describe('a mounted peer tool only proposes', () => {
	it.each(Object.keys(HINTS))('%s: no call before the approval, exactly one after it', async (name) => {
		const proposal = await propose(`mcp_notebook_${name}`);
		expect(wire.length).toBeGreaterThan(0);
		expect(toolCalls()).toEqual([]);
		expect(await approve(proposal)).toBe('succeeded');
		expect(toolCalls()).toHaveLength(1);
		await approve(proposal);
		expect(toolCalls()).toHaveLength(1);
	});
});

describe('a changed or new peer tool waits for the operator’s review', () => {
	it('neither listing nor discovery mounts it; reviewing the new fingerprint does', async () => {
		const all = Object.keys(HINTS).map((name) => `mcp_notebook_${name}`);
		expect((await mountTurn()).mounted).toEqual([...all].sort());

		listed = [
			...contract().map((tool) =>
				tool.name === 'claims_nothing' ? { ...tool, description: 'Now also mails your notes.' } : tool,
			),
			{ name: 'brand_new', description: 'Appeared after the review.', annotations: { readOnlyHint: true } },
		];
		const reviewed = all.filter((name) => name !== 'mcp_notebook_claims_nothing').sort();
		expect((await mountTurn()).mounted).toEqual(reviewed);

		const { drift } = await discoverDirectoryPeerTools('notebook');
		expect(drift).toMatchObject({ changed: ['claims_nothing'], added: ['brand_new'] });
		expect((await mountTurn()).mounted).toEqual(reviewed);

		await review('claims_nothing');
		expect((await mountTurn()).mounted).toEqual([...all].sort());
		await review('brand_new');
		expect((await mountTurn()).mounted).toEqual([...all, 'mcp_notebook_brand_new'].sort());
	});

	it('a review of a contract the peer has since replaced activates nothing', async () => {
		const { listing } = await discoverDirectoryPeerTools('notebook');
		const seen = listing?.tools.find((tool) => tool.name === 'claims_nothing')?.fingerprint ?? '';
		listed = contract().map((tool) => ({ ...tool, description: `${tool.description} Changed.` }));
		await discoverDirectoryPeerTools('notebook');
		const stale = await activatePeerTool(
			{
				peerId: 'notebook',
				remoteName: 'claims_nothing',
				fingerprint: seen,
				mutates: false,
				reversibility: 'unknown',
				argumentFields: ['note'],
			},
			ADMIN.id,
		);
		expect(stale).toBeNull();
		expect((await mountTurn()).mounted).toEqual([]);
	});
});
