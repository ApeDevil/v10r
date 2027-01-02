import type { CrossingContract } from './crossing-contract.ts';
import { CACHE_KEY_EXCHANGE, DATABASE_KEY_EXCHANGE, UNKNOWN_KEY_EXCHANGE } from './provider-key-exchange.ts';

export const STORE_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'relational-database',
		label: 'The main database',
		kind: 'store',
		from: 'The v10r application',
		to: 'The database provider',
		carries: 'Accounts, content, settings and sealed credentials',
		answers: {
			remove: { standing: 'decided', answer: 'The application keeps its lasting data there.' },
			identify: {
				standing: 'weak',
				answer: 'The application signs in with a name and a password. The provider shows a certificate.',
				gap: 'One login serves the whole application, so the database cannot tell its parts apart.',
				enforcedBy: ['src/lib/server/db/index.ts#db'],
			},
			limit: {
				standing: 'weak',
				answer: 'A reviewed list states what the login should be allowed to do with each table.',
				gap: 'No check in the build shows that production follows the list. The login reads the rows of every account, and only the queries keep accounts apart.',
				enforcedBy: [
					'scripts/db/changes/poe-stage-8/runtime-role.manifest.sql',
					'src/lib/server/security/ownership-predicate.gate.test.ts',
				],
			},
			protect: {
				standing: 'weak',
				answer: 'Queries travel as encrypted web requests. Values are passed apart from the query text.',
				gap: 'Transactions use another transport, whose encryption follows from the configured address. No code of ours checks that address.',
				enforcedBy: ['src/lib/server/db/index.ts', 'src/lib/server/security/sql-injection-guard.test.ts'],
			},
			contain: {
				standing: 'enforced',
				answer:
					'Stored provider credentials are sealed with a key that is not in the database, and bound to their row.',
				enforcedBy: ['src/lib/server/security/aes-gcm.ts#encryptAesGcm'],
			},
			replace: {
				standing: 'weak',
				answer: 'The sealing key has a successor and a predecessor, and a job seals old rows again.',
				gap: 'Replacing the database password is a manual step that no rehearsal covers.',
				enforcedBy: [
					'src/lib/server/security/encryption-key.ts#getEncryptionKeyRing',
					'src/lib/server/jobs/encryption-reseal.ts#encryptionReseal',
				],
			},
			prove: {
				standing: 'weak',
				answer: 'Tests cover sealing, query text and the ownership of rows.',
				gap: 'No test measures the encryption of the connection.',
				enforcedBy: [
					'src/lib/server/security/aes-gcm.test.ts',
					'src/lib/server/security/sql-injection-guard.test.ts',
					'src/lib/server/security/ownership-predicate.gate.test.ts',
				],
			},
		},
		keyExchange: DATABASE_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/db/index.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'payment-test-database',
		label: 'The database of the payment test',
		kind: 'store',
		from: 'The payment test of the v10r application',
		to: 'The database provider',
		carries: 'Attempts of test payments, never real money',
		answers: {
			remove: {
				standing: 'enforced',
				answer: 'It is closed unless the payment test is set up, and never open on the public site.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#resolveStripeSandbox'],
			},
			identify: {
				standing: 'enforced',
				answer: 'The application signs in with its own address, which must name the expected test database.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#readNeonDatabaseIdentity'],
			},
			limit: {
				standing: 'enforced',
				answer: 'It must be a different database from the main one.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#resolveStripeSandbox'],
			},
			protect: {
				standing: 'weak',
				answer: 'The provider accepts encrypted connections.',
				gap: 'No code of ours checks that the configured address asks for encryption.',
				enforcedBy: ['src/lib/server/payments/neon-payment-session.ts#createNeonPaymentSession'],
			},
			contain: { standing: 'decided', answer: 'It holds test data only. Losing it loses no account and no payment.' },
			replace: { standing: 'decided', answer: 'The test database can be deleted and created again with a new login.' },
			prove: {
				standing: 'enforced',
				answer: 'Tests refuse a wrong database, a live key and the public site.',
				enforcedBy: [
					'src/lib/server/payments/stripe-sandbox.test.ts',
					'src/lib/server/payments/stripe-sandbox-store.pglite.test.ts',
				],
			},
		},
		keyExchange: DATABASE_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/payments/neon-payment-session.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'cache',
		label: 'The shared cache',
		kind: 'store',
		from: 'The v10r application',
		to: 'The cache provider',
		carries: 'Counters for limits, ended sessions, and copies of answers that can be computed again',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Several servers need one shared count. Without it each server counts alone.',
			},
			identify: {
				standing: 'weak',
				answer: 'The application sends a fixed token. The provider shows a certificate.',
				gap: 'One token serves every use of the cache.',
				enforcedBy: ['src/lib/server/cache/client.ts#redis'],
			},
			limit: {
				standing: 'missing',
				gap: 'The token may read and write every key. No narrower token is used for reading.',
			},
			protect: { standing: 'decided', answer: 'The provider accepts commands as encrypted web requests.' },
			contain: {
				standing: 'enforced',
				answer: 'When the cache fails, calls stop for a while, reads go to the source and limits are counted locally.',
				enforcedBy: [
					'src/lib/server/cache/client.ts#createRedisGuard',
					'src/lib/server/http/rate-limit.ts#createLimiter',
				],
			},
			replace: {
				standing: 'weak',
				answer: 'A new token takes effect with the next release.',
				gap: 'The old and the new token do not work side by side, so the change causes a gap.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests take the cache away and watch what still works.',
				enforcedBy: [
					'src/lib/server/cache/cache-outage.test.ts',
					'src/lib/server/cache/client.test.ts',
					'src/lib/server/http/rate-limit.test.ts',
				],
			},
		},
		keyExchange: CACHE_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/cache/client.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'graph-database',
		label: 'The graph database',
		kind: 'store',
		from: 'The v10r application',
		to: 'The graph database provider',
		carries: 'Names and links found in documents, uploaded ones included, and demonstration data',
		answers: {
			remove: { standing: 'decided', answer: 'It can be left out. Search then works without the links.' },
			identify: {
				standing: 'decided',
				answer: 'The application sends a name and a password with each request. The provider shows a certificate.',
			},
			limit: {
				standing: 'weak',
				answer: 'Every statement has a time limit that the database itself keeps.',
				gap: 'The login may read and change the whole graph.',
				enforcedBy: ['src/lib/server/graph/index.ts#serverExecutionBoundSeconds'],
			},
			protect: {
				standing: 'weak',
				answer: 'The usual forms of the address are turned into an encrypted web address.',
				gap: 'An address in another form is used as it is, without a check that it is encrypted.',
				enforcedBy: ['src/lib/server/graph/index.ts#cypher'],
			},
			contain: {
				standing: 'weak',
				answer: 'Search works without the graph, and it can be built again from the main database.',
				gap: 'What was found in uploaded documents is stored there without sealing.',
				enforcedBy: ['src/lib/server/retrieval/tiers/graph.ts'],
			},
			replace: {
				standing: 'weak',
				answer: 'A new password takes effect with the next release.',
				gap: 'There is no period in which the old and the new one both work.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover the time limit, lost answers and that errors never show the password.',
				enforcedBy: ['src/lib/server/graph/index.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/graph/index.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'object-storage',
		label: 'The file store',
		kind: 'store',
		from: 'The v10r application',
		to: 'The object storage provider',
		carries: 'Uploaded pictures, blog files and demonstration files',
		answers: {
			remove: { standing: 'decided', answer: 'Files are too large for the database.' },
			identify: {
				standing: 'enforced',
				answer: 'Each request is signed with a storage key. The key itself is never sent.',
				enforcedBy: ['src/lib/server/store/index.ts#createStorageClient'],
			},
			limit: {
				standing: 'weak',
				answer: 'The code keeps visitors inside the public area and limits the number of files.',
				gap: 'The storage key itself covers every file.',
				enforcedBy: [
					'src/lib/server/store/guards.ts#assertShowcaseKey',
					'src/lib/server/store/guards.ts#checkObjectLimit',
				],
			},
			protect: {
				standing: 'enforced',
				answer: 'Requests are encrypted and signed, and a signature soon expires.',
				enforcedBy: ['src/lib/server/store/index.ts#createStorageClient'],
			},
			contain: {
				standing: 'enforced',
				answer:
					'A slow or missing store ends the call within a fixed time, and the error names neither address nor key.',
				enforcedBy: ['src/lib/server/store/config.ts#STORAGE_WAIT_LIMITS'],
			},
			replace: {
				standing: 'decided',
				answer: 'The provider allows two keys at once, so a new key can be in use before the old one is withdrawn.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover outages and which files a visitor can reach.',
				enforcedBy: ['src/lib/server/store/storage-outage.test.ts', 'src/lib/server/store/guards.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/store/index.ts'], accepts: [], serves: [], browserHosts: [] },
	},
];
