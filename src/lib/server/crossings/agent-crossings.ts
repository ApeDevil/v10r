import type { CrossingContract } from './crossing-contract.ts';
import { SITE_KEY_EXCHANGE, UNKNOWN_KEY_EXCHANGE } from './provider-key-exchange.ts';

export const AGENT_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'public-mcp',
		label: 'Any agent reading patterns (MCP)',
		kind: 'agent',
		from: 'Any AI agent or tool',
		to: 'The public MCP endpoints of the v10r application',
		carries: 'Questions about patterns, and answers from the public pattern library',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Agents reading the patterns is a purpose of v10r. The endpoints hold nothing private.',
			},
			identify: {
				standing: 'decided',
				answer: 'Nobody is identified. The operator can mark own calls for the statistics, which opens nothing.',
			},
			limit: {
				standing: 'enforced',
				answer: 'Only reading tools are offered, calls are counted per address and the size of a request is limited.',
				enforcedBy: ['src/lib/server/mcp/surfaces.test.ts', 'src/lib/server/http/rate-limit.ts#createLimiter'],
			},
			protect: {
				standing: 'decided',
				answer:
					'The site has an encrypted address only. The answers are public, so reading them on the way tells little.',
			},
			contain: {
				standing: 'enforced',
				answer:
					'The tools only read public patterns. The part that speaks the protocol reaches neither database nor cache.',
				enforcedBy: ['src/lib/server/mcp/http.boundary.gate.test.ts', 'src/lib/server/mcp/surfaces.test.ts'],
			},
			replace: { standing: 'decided', answer: 'There is no key. An endpoint can be switched off with a release.' },
			prove: {
				standing: 'enforced',
				answer: 'Tests list the offered tools and call each endpoint without a key.',
				enforcedBy: [
					'src/routes/api/mcp/public/server.test.ts',
					'src/routes/api/mcp/experiences/server.test.ts',
					'src/routes/api/mcp/velociraptor/server.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: ['src/lib/server/mcp/telemetry/self-traffic.ts'],
			serves: [
				'src/routes/api/mcp/public/+server.ts',
				'src/routes/api/mcp/experiences/+server.ts',
				'src/routes/api/mcp/velociraptor/+server.ts',
			],
			browserHosts: [],
		},
	},
	{
		id: 'operator-mcp',
		label: 'The own agents of the operator (MCP)',
		kind: 'agent',
		from: 'An AI agent of the operator',
		to: 'The closed MCP endpoints of the v10r application',
		carries: 'Questions about how the site runs, and the answers',
		answers: {
			remove: { standing: 'decided', answer: 'An endpoint without its secret answers that it is not set up.' },
			identify: {
				standing: 'enforced',
				answer: 'Each endpoint has its own fixed secret that is compared in constant time.',
				enforcedBy: [
					'src/lib/server/mcp/auth.ts#verifyAdminMcpBearer',
					'src/lib/server/mcp/auth.ts#verifyPrivateMcpBearer',
				],
			},
			limit: {
				standing: 'enforced',
				answer: 'The secret of one endpoint does not open the other. Attempts are counted before the secret is read.',
				enforcedBy: ['src/routes/api/mcp/bearer-surfaces.test.ts'],
			},
			protect: {
				standing: 'weak',
				answer: 'The site has an encrypted address only.',
				gap: 'The same secret can be sent again until it is replaced.',
				enforcedBy: ['src/lib/server/mcp/auth.ts#verifyMcpBearer'],
			},
			contain: {
				standing: 'weak',
				answer: 'A stolen secret opens one endpoint and no account.',
				gap: 'It never expires, and everybody who holds it looks the same.',
				enforcedBy: ['src/lib/server/mcp/auth.ts#verifyMcpBearer'],
			},
			replace: {
				standing: 'weak',
				answer: 'A new secret takes effect with the next release.',
				gap: 'Only one secret works at a time, so agents fail until they get the new one.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests call with no secret, a wrong one and that of the other endpoint.',
				enforcedBy: ['src/lib/server/mcp/auth.test.ts', 'src/routes/api/mcp/bearer-surfaces.test.ts'],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/mcp/auth.ts#verifyAdminMcpBearer',
				'src/lib/server/mcp/auth.ts#verifyPrivateMcpBearer',
				'src/routes/api/mcp/admin/+server.ts',
				'src/routes/api/mcp/private/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'authorized-mcp',
		label: 'An agent acting for a person (MCP)',
		kind: 'agent',
		from: 'An AI agent that a person allowed',
		to: 'The protected MCP endpoints of the v10r application',
		carries: 'Orders for three-dimensional models and other tools, and their results',
		answers: {
			remove: { standing: 'decided', answer: 'Endpoints that nobody needs yet are switched off.' },
			identify: {
				standing: 'enforced',
				answer:
					'The person signs in and agrees. The agent then shows a signed token that names the person and the endpoint.',
				enforcedBy: ['src/lib/server/auth/resource-access.ts#verifyResourceAccess'],
			},
			limit: {
				standing: 'enforced',
				answer: 'A token opens one endpoint and nothing else, and each account has a number of calls.',
				enforcedBy: [
					'src/lib/server/auth/protected-mcp-services.ts#PROTECTED_MCP_SERVICES',
					'src/routes/api/mcp/3d/account-quota.test.ts',
				],
			},
			protect: {
				standing: 'weak',
				answer:
					'The site has an encrypted address only. The step that issues a token is bound to the agent that began it.',
				gap: 'The token is not bound to the agent that holds it. A copy works until it expires.',
				enforcedBy: ['src/lib/server/auth/index.ts'],
			},
			contain: {
				standing: 'enforced',
				answer: 'A token lives for fifteen minutes, and each call checks that the permission still stands.',
				enforcedBy: [
					'src/lib/server/auth/protected-mcp-services.ts#MCP_ACCESS_TOKEN_TTL',
					'src/lib/server/auth/resource-access.ts#verifyResourceAccess',
				],
			},
			replace: {
				standing: 'enforced',
				answer: 'A person can withdraw the permission of an agent in the account, and the next call is refused.',
				enforcedBy: ['src/lib/server/auth/application-authorizations.ts'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests run the whole permission with foreign tokens, reuse, withdrawal and a blocked account.',
				enforcedBy: ['src/lib/server/auth/mcp-authorization.pglite.test.ts'],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/auth/resource-access.ts#verifyResourceAccess',
				'src/routes/api/mcp/3d/+server.ts',
				'src/routes/api/mcp/patterns/+server.ts',
				'src/routes/api/mcp/v10r-lab/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'mcp-client-description',
		label: 'Reading who an agent says it is (MCP)',
		kind: 'agent',
		from: 'The v10r application',
		to: 'The web address an agent gives as its name',
		carries: 'The public description of the agent. Nothing secret is sent',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'An agent can also register itself. Then its name is shown as its own claim.',
			},
			identify: {
				standing: 'decided',
				answer:
					'Whoever controls the web address controls the description. The certificate shows which address that is.',
			},
			limit: {
				standing: 'enforced',
				answer: 'Only the description is read, in the form the protocol asks for.',
				enforcedBy: ['src/lib/server/auth/index.ts'],
			},
			protect: {
				standing: 'decided',
				answer: 'The sign-in library reads only encrypted addresses and keeps internal networks out.',
			},
			contain: {
				standing: 'decided',
				answer: 'A false description can mislead about a name. The person still sees the address and must agree.',
			},
			replace: { standing: 'decided', answer: 'No key is used. The agent changes its description at its address.' },
			prove: {
				standing: 'weak',
				answer: 'Tests accept a description from its address and mark a self-made name as a claim.',
				gap: 'How the library refuses internal networks is its own code and is not tested here.',
				enforcedBy: ['src/lib/server/auth/mcp-authorization.pglite.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/auth/index.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'mcp-peer',
		label: 'Using the tools of another system (MCP)',
		kind: 'agent',
		from: 'The assistant of the v10r application',
		to: 'An MCP server the operator listed',
		carries: 'The arguments of a tool call that were approved, and the result',
		answers: {
			remove: { standing: 'decided', answer: 'No other system is used unless the operator lists it.' },
			identify: {
				standing: 'enforced',
				answer: 'The certificate must fit the listed name. The own secret is chosen for each system.',
				enforcedBy: [
					'src/lib/server/http/pinned-fetch.ts#fetchPinned',
					'src/lib/server/ai/mcp-client/endpoint-guard.ts',
				],
			},
			limit: {
				standing: 'enforced',
				answer:
					'Only listed tools, with limits on calls, sizes and time. A call that changes something needs approval.',
				enforcedBy: [
					'src/lib/server/ai/mcp-client/config.ts#PEER_CALLS_PER_TURN',
					'src/lib/server/ai/mcp-client/approved-call.ts#callApprovedPeerTool',
				],
			},
			protect: {
				standing: 'enforced',
				answer: 'Only encrypted addresses. A redirect is refused, and cookies or foreign keys are removed.',
				enforcedBy: [
					'src/lib/server/http/peer-egress.ts#createPeerEgressFetch',
					'src/lib/server/ai/mcp-client/endpoint-guard.ts#parsePeerUrl',
				],
			},
			contain: {
				standing: 'enforced',
				answer: 'Results are treated as untrusted text, and internal networks cannot be reached.',
				enforcedBy: [
					'src/lib/server/ai/untrusted-content.gate.test.ts',
					'src/lib/server/http/egress-address.ts#resolvePinnedAddress',
				],
			},
			replace: {
				standing: 'decided',
				answer: 'Each system has its own secret, so one can be replaced or removed without touching the others.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests try internal addresses, redirects, oversized answers and changed tools.',
				enforcedBy: [
					'src/lib/server/ai/mcp-client/endpoint-guard.test.ts',
					'src/lib/server/ai/mcp-client/mcp-client.gate.test.ts',
					'src/lib/server/ai/mcp-client/approved-call.test.ts',
					'src/lib/server/http/peer-egress.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/ai/mcp-client/peer-tools.ts', 'src/lib/server/http/pinned-fetch.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'a2a-review',
		label: 'Another agent asking for a review (A2A)',
		kind: 'agent',
		from: 'Any AI agent',
		to: 'The review agent of the v10r application',
		carries: 'The description of an architecture, and the findings about it',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'It shows how agents hand over work. It can be switched off with a release.',
			},
			identify: { standing: 'decided', answer: 'Nobody is identified. The review needs no account.' },
			limit: {
				standing: 'enforced',
				answer: 'It can only run fixed checks on what was sent. Calls and sizes are limited.',
				enforcedBy: ['src/lib/server/a2a/config.ts#A2A_SERVER_LIMITS', 'src/routes/api/a2a/+server.ts'],
			},
			protect: {
				standing: 'decided',
				answer: 'The site has an encrypted address only. The hosting provider can read what is sent.',
			},
			contain: {
				standing: 'enforced',
				answer: 'The review reaches no model, no database and no outgoing call, and keeps nothing.',
				enforcedBy: ['src/lib/server/a2a/http.adapter.test.ts'],
			},
			replace: { standing: 'decided', answer: 'There is no key.' },
			prove: {
				standing: 'enforced',
				answer: 'Tests cover sizes, wrong requests and what the code can reach.',
				enforcedBy: ['src/lib/server/a2a/http.adapter.test.ts'],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [],
			serves: ['src/routes/api/a2a/+server.ts', 'src/routes/.well-known/agent-card.json/+server.ts'],
			browserHosts: [],
		},
	},
	{
		id: 'a2a-peer',
		label: 'Handing work to another agent (A2A)',
		kind: 'agent',
		from: 'The assistant of the v10r application',
		to: 'An agent the operator listed',
		carries: 'The description of an architecture that a person approved for sending, and the findings',
		answers: {
			remove: { standing: 'decided', answer: 'No other agent is used unless the operator lists it.' },
			identify: {
				standing: 'enforced',
				answer:
					'The address must be on the list and its certificate must fit. What the agent says about itself proves nothing.',
				enforcedBy: [
					'src/lib/server/a2a/peer-policy.ts#checkPeerUrl',
					'src/lib/server/http/pinned-fetch.ts#fetchPinned',
				],
			},
			limit: {
				standing: 'enforced',
				answer: 'Approval covers one agent as it described itself. A changed description is refused.',
				enforcedBy: [
					'src/lib/server/a2a/peer-card.ts#peerCardDigest',
					'src/lib/server/a2a/config.ts#A2A_DELEGATION_LIMITS',
				],
			},
			protect: {
				standing: 'enforced',
				answer: 'Only encrypted addresses. A redirect is refused, and cookies or foreign keys are removed.',
				enforcedBy: [
					'src/lib/server/http/peer-egress.ts#createPeerEgressFetch',
					'src/lib/server/a2a/guarded-fetch.ts#createA2aPeerFetch',
				],
			},
			contain: {
				standing: 'enforced',
				answer: 'Findings are kept as a claim that nobody verified, and internal networks cannot be reached.',
				enforcedBy: ['src/lib/server/a2a/delegate.ts', 'src/lib/server/a2a/peer-policy.ts#checkPeerUrl'],
			},
			replace: {
				standing: 'decided',
				answer: 'Each agent has its own secret, so one can be replaced or removed without touching the others.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests try unlisted agents, internal addresses, redirects and changed descriptions.',
				enforcedBy: ['src/lib/server/a2a/delegate.test.ts', 'src/lib/server/http/peer-egress.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: [
				'src/lib/server/a2a/delegate.ts',
				'src/lib/server/a2a/peer-card.ts',
				'src/lib/server/http/pinned-fetch.ts',
			],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
];
