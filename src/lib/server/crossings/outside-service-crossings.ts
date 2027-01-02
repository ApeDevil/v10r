import type { CrossingAnswer, CrossingContract } from './crossing-contract.ts';
import { CACHE_KEY_EXCHANGE, UNKNOWN_KEY_EXCHANGE } from './provider-key-exchange.ts';

const FIXED_ENCRYPTED_ADDRESS =
	'The encrypted address of the service is written in the code, and its certificate is checked.';

const KEY_WITH_NEXT_RELEASE: CrossingAnswer = {
	standing: 'decided',
	answer:
		'A new key is created at the provider, takes effect with the next release, and the old one is then withdrawn.',
};

export const OUTSIDE_SERVICE_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'ai-model-providers',
		label: 'AI model providers',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The model providers an administrator connected',
		carries: 'Questions, the passages that help to answer them, and pictures in one showcase',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'It can be switched off for each provider. The assistant and the search by meaning need one.',
			},
			identify: {
				standing: 'enforced',
				answer: 'Each provider gets its own key, which is opened only to make the call.',
				enforcedBy: ['src/lib/server/ai/connections.ts'],
			},
			limit: {
				standing: 'enforced',
				answer: 'Tokens are reserved before a call, per person and for the whole site.',
				enforcedBy: [
					'src/lib/server/ai/config.ts#SITE_DAILY_TOKEN_CAP',
					'src/lib/server/ai/metered-calls.gate.test.ts',
				],
			},
			protect: {
				standing: 'decided',
				answer: 'The libraries of the providers use encrypted addresses. The provider reads what it is sent.',
			},
			contain: {
				standing: 'enforced',
				answer: 'Stored keys are sealed. An answer is treated as untrusted and cannot act without approval.',
				enforcedBy: [
					'src/lib/server/security/aes-gcm.ts#encryptAesGcm',
					'src/lib/server/ai/untrusted-content.gate.test.ts',
					'src/lib/server/ai/tool-approval.gate.test.ts',
				],
			},
			replace: {
				standing: 'enforced',
				answer: 'An administrator can replace, test or remove a key in the settings, without a release.',
				enforcedBy: ['src/lib/server/ai/connection-settings.ts'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover sealed keys, budgets and untrusted answers.',
				enforcedBy: [
					'src/lib/server/ai/connections.test.ts',
					'src/lib/server/ai/connection-settings.test.ts',
					'src/lib/server/ai/budget.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: [
				'src/lib/server/ai/connections.ts',
				'src/lib/server/retrieval/embed.ts',
				'src/lib/server/showcases/image-kit/embed.ts',
			],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'speech-transcription',
		label: 'Turning speech into text',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The transcription provider',
		carries: 'A short recording of a voice, and the text that comes back',
		answers: {
			remove: {
				standing: 'enforced',
				answer: 'It is offered only when its own account is set up. Otherwise the button is missing.',
				enforcedBy: ['src/lib/server/http/transcription.ts#transcriptionAccount'],
			},
			identify: { standing: 'decided', answer: 'The application sends a token that is used for nothing else.' },
			limit: {
				standing: 'enforced',
				answer: 'Length, size and number of recordings are limited, and a paid account is refused.',
				enforcedBy: [
					'src/lib/server/http/transcription.ts#transcriptionAccount',
					'src/lib/server/transcription/transcription-bounds.gate.test.ts',
				],
			},
			protect: {
				standing: 'enforced',
				answer: 'The recording goes to one encrypted address. A redirect ends the call.',
				enforcedBy: ['src/lib/server/http/transcription.ts'],
			},
			contain: {
				standing: 'enforced',
				answer: 'The answer has a largest size and a time limit. The recording is not stored here.',
				enforcedBy: ['src/lib/server/http/transcription.ts'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests cover the limits and the refusal of other accounts.',
				enforcedBy: [
					'src/lib/server/transcription/transcription-bounds.gate.test.ts',
					'src/routes/api/transcription/server.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/http/transcription.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'email-sending',
		label: 'Sending email',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The email provider',
		carries: 'Email addresses, sign-in links and codes, and notices',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Sign-in by email needs it. An account with a passkey or a provider works without it.',
			},
			identify: { standing: 'decided', answer: 'The application sends a fixed key. The provider shows a certificate.' },
			limit: {
				standing: 'weak',
				answer: 'Requests for sign-in emails are counted, and accounts without an address get none.',
				gap: 'The code cannot show whether the key may only send.',
				enforcedBy: [
					'src/lib/server/auth/auth-rate-limit.ts#authRateLimitBucket',
					'src/lib/server/auth/send-auth-email.ts#sendAuthEmail',
				],
			},
			protect: {
				standing: 'weak',
				answer: FIXED_ENCRYPTED_ADDRESS,
				gap: 'The provider and every mail server on the way can read a sign-in link.',
				enforcedBy: ['src/lib/server/auth/send-auth-email.ts#sendAuthEmail'],
			},
			contain: {
				standing: 'enforced',
				answer: 'A sign-in link lives for five minutes and works once. A slow provider ends within a fixed time.',
				enforcedBy: [
					'src/lib/server/auth/config.ts#MAGIC_LINK_EXPIRES_IN',
					'src/lib/server/notifications/config.ts#DELIVERY_SEND_TIMEOUT_MS',
				],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests cover outages, repeated sends and accounts without an address.',
				enforcedBy: [
					'src/lib/server/auth/send-auth-email-outage.pglite.test.ts',
					'src/lib/server/notifications/channels/outbound-channels.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/auth/send-auth-email.ts', 'src/lib/server/notifications/channels/email.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'telegram-bot',
		label: 'Notices through Telegram',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The Telegram service',
		carries: 'Notices for people who linked a chat',
		answers: {
			remove: { standing: 'decided', answer: 'It is used only for people who linked a chat, and can be left out.' },
			identify: {
				standing: 'decided',
				answer: 'The bot is known by one fixed token. The service shows a certificate.',
			},
			limit: { standing: 'decided', answer: 'The bot can write only to people who started a chat with it.' },
			protect: {
				standing: 'weak',
				answer: FIXED_ENCRYPTED_ADDRESS,
				gap: 'The service wants the token inside the address of each call, where logs on the way may keep it.',
				enforcedBy: ['src/lib/server/notifications/channels/telegram.ts'],
			},
			contain: {
				standing: 'weak',
				answer: 'Sending notices ends within a fixed time, and other ways of notice go on.',
				gap: 'Whoever holds the token can write as the bot. The answers while linking a chat have no time limit.',
				enforcedBy: ['src/lib/server/notifications/config.ts#DELIVERY_SEND_TIMEOUT_MS'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests cover time limits and linking.',
				enforcedBy: [
					'src/lib/server/notifications/channels/outbound-channels.test.ts',
					'src/lib/server/notifications/channel-linking.pglite.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: [
				'src/lib/server/notifications/channels/telegram.ts',
				'src/lib/server/notifications/channel-linking.ts',
				'src/lib/server/notifications/health.ts',
			],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'discord-bot',
		label: 'Notices through Discord',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The Discord service',
		carries: 'Notices for people who linked an account, and the proof of that link',
		answers: {
			remove: { standing: 'decided', answer: 'It is used only for people who linked an account, and can be left out.' },
			identify: {
				standing: 'decided',
				answer: 'The bot is known by one fixed token. The service shows a certificate.',
			},
			limit: {
				standing: 'decided',
				answer: 'The token of the person is used once to read who they are, and is not kept.',
			},
			protect: {
				standing: 'enforced',
				answer: `${FIXED_ENCRYPTED_ADDRESS} The answer must belong to the browser that started the link.`,
				enforcedBy: [
					'src/lib/server/notifications/channels/discord.ts',
					'src/routes/[[locale=locale]]/account/notifications/settings/discord/callback/+page.server.ts',
				],
			},
			contain: {
				standing: 'weak',
				answer: 'Sending notices ends within a fixed time, and other ways of notice go on.',
				gap: 'Whoever holds the token can write as the bot. The calls while linking have no time limit.',
				enforcedBy: ['src/lib/server/notifications/config.ts#DELIVERY_SEND_TIMEOUT_MS'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'weak',
				answer: 'Tests cover sending and linking.',
				gap: 'No test drives the return from the service through the page that receives it.',
				enforcedBy: [
					'src/lib/server/notifications/channels/outbound-channels.test.ts',
					'src/lib/server/notifications/channel-linking.pglite.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: [
				'src/lib/server/notifications/channels/discord.ts',
				'src/lib/server/notifications/health.ts',
				'src/routes/[[locale=locale]]/account/notifications/settings/discord/callback/+page.server.ts',
			],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'web-push',
		label: 'Notices to a device',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The push service of the browser maker',
		carries: 'A short general text. The content itself is read on the site after sign-in',
		answers: {
			remove: { standing: 'decided', answer: 'It is used only on devices where a person allowed it.' },
			identify: {
				standing: 'enforced',
				answer: 'Each message is signed with the key of the application.',
				enforcedBy: ['src/lib/server/notifications/channels/web-push.ts#WebPushChannel'],
			},
			limit: {
				standing: 'weak',
				answer:
					'Only a signed-in person can register a device, a few times an hour, and the address must be encrypted.',
				gap: 'The address comes from the browser and is not checked against known push services or internal networks.',
				enforcedBy: ['src/routes/api/notifications/push/+server.ts'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The text is sealed for the one browser. The push service cannot read it.',
				enforcedBy: ['src/lib/server/notifications/channels/web-push.ts#WebPushChannel'],
			},
			contain: {
				standing: 'enforced',
				answer: 'The answer of the service is never shown. Dead addresses are removed and slow ones end.',
				enforcedBy: ['src/lib/server/notifications/channels/web-push.ts#WebPushChannel'],
			},
			replace: {
				standing: 'weak',
				answer: 'A new signing key can be set with the next release.',
				gap: 'Every device must then be registered again by its owner.',
				enforcedBy: [],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover sending, removing dead addresses and the general text.',
				enforcedBy: ['src/lib/server/notifications/channels/web-push.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/notifications/channels/web-push.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'sign-in-providers',
		label: 'Signing in with another account',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'The sign-in providers',
		carries: 'The proof that a person has an account there, with name and email address',
		answers: {
			remove: { standing: 'decided', answer: 'A person can sign in without it, by email or passkey.' },
			identify: {
				standing: 'enforced',
				answer: 'The application proves itself with a secret. The answer must belong to the browser that asked.',
				enforcedBy: ['src/lib/server/auth/index.ts', 'src/lib/server/auth/telegram-sign-in.ts'],
			},
			limit: {
				standing: 'enforced',
				answer: 'Only the identity is asked for, no right to act for the person.',
				enforcedBy: ['src/lib/server/auth/oauth-sign-in.pglite.test.ts'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The answer of the provider works once, in the browser that started it. Stored tokens are encrypted.',
				enforcedBy: ['src/lib/server/auth/index.ts'],
			},
			contain: {
				standing: 'enforced',
				answer: 'An account at a provider is never joined to an existing account by its email address alone.',
				enforcedBy: ['src/lib/server/auth/index.ts'],
			},
			replace: {
				standing: 'weak',
				answer: 'A person can unlink a provider. The secret of the application changes with a release.',
				gap: 'Deleting an account removes the stored tokens here but does not withdraw them at the provider.',
				enforcedBy: ['src/lib/server/auth/ways-in.ts#unlinkProvider'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests play the provider and try foreign, invented and repeated answers.',
				enforcedBy: [
					'src/lib/server/auth/oauth-sign-in.pglite.test.ts',
					'src/lib/server/auth/messenger-sign-in.pglite.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/auth/index.ts', 'src/lib/server/auth/telegram-sign-in.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'name-registers',
		label: 'Registers and searches for the name check',
		kind: 'outside-service',
		from: 'The v10r application',
		to: 'Public registers of domains, companies and brands, and a web search',
		carries: 'The name that is checked, and what the registers say about it',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'The name check is nothing without them. A source without a key is left out.',
			},
			identify: { standing: 'decided', answer: 'Some registers need no key. The others get a key of their own.' },
			limit: {
				standing: 'enforced',
				answer: 'Each check asks each source a limited number of times, and a source that asks for a pause gets one.',
				enforcedBy: ['src/lib/server/name-check/check.ts', 'src/lib/server/name-check/fetch-json.ts#fetchJson'],
			},
			protect: {
				standing: 'decided',
				answer: 'Encrypted addresses are used. A register sees the checked name but not who asks.',
			},
			contain: {
				standing: 'enforced',
				answer: 'Stored keys are sealed, a failing source is named as missing, and logs never hold the checked name.',
				enforcedBy: ['src/lib/server/name-check/fetch-json.ts#fetchJson', 'src/lib/server/name-check/check.ts'],
			},
			replace: {
				standing: 'decided',
				answer: 'An administrator can replace, test or remove a key in the settings, without a release.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover pauses, failures and wrong keys.',
				enforcedBy: [
					'src/lib/server/name-check/fetch-json.test.ts',
					'src/lib/server/name-check/connection-test.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/name-check/check.ts', 'src/lib/server/name-check/connection-test.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'crawler-address-lists',
		label: 'Address lists of known crawlers',
		kind: 'outside-service',
		from: 'A scheduled job of the v10r application',
		to: 'The public lists of crawler and hosting companies',
		carries: 'Public network addresses. Nothing is sent',
		answers: {
			remove: { standing: 'decided', answer: 'Without the lists a false crawler could not be told from a real one.' },
			identify: { standing: 'decided', answer: 'The lists are public. The server shows a certificate.' },
			limit: {
				standing: 'enforced',
				answer: 'Only listed addresses are read, and one time budget covers the whole run.',
				enforcedBy: ['src/lib/server/jobs/bot-ranges-refresh.ts#botRangesRefresh'],
			},
			protect: {
				standing: 'weak',
				answer: 'The lists are read over encrypted addresses.',
				gap: 'The lists are not signed, and the size of a download has no limit.',
				enforcedBy: ['src/lib/server/jobs/bot-ranges-refresh.ts'],
			},
			contain: {
				standing: 'enforced',
				answer: 'A failed or empty list keeps the last good one. A wrong list only mislabels visits.',
				enforcedBy: ['src/lib/server/jobs/bot-ranges-refresh.ts#botRangesRefresh'],
			},
			replace: { standing: 'decided', answer: 'No key is used. A source is changed in the code.' },
			prove: {
				standing: 'enforced',
				answer: 'Tests cover hanging and failing lists.',
				enforcedBy: ['src/lib/server/jobs/bot-ranges-refresh.pglite.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/jobs/bot-ranges-refresh.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'database-management',
		label: 'Managing the database',
		kind: 'outside-service',
		from: 'The administration area of the v10r application',
		to: 'The management interface of the database provider',
		carries: 'The list of database copies, and the order to reset a test copy',
		answers: {
			remove: { standing: 'decided', answer: 'It works only when its key is set. The site runs without it.' },
			identify: { standing: 'decided', answer: 'The application sends a fixed key. The provider shows a certificate.' },
			limit: {
				standing: 'weak',
				answer: 'The code resets only the one named test copy, and only for an administrator.',
				gap: 'The key itself may do more than that, up to changing the main database.',
				enforcedBy: ['src/lib/server/neon/branches.ts#resolveTargets'],
			},
			protect: {
				standing: 'enforced',
				answer: FIXED_ENCRYPTED_ADDRESS,
				enforcedBy: ['src/lib/server/neon/client.ts'],
			},
			contain: {
				standing: 'weak',
				answer: 'Errors name a status and never the answer or the key.',
				gap: 'A stolen key could harm the main database. The calls have no time limit of their own.',
				enforcedBy: ['src/lib/server/neon/client.ts'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests cover the choice of the copy and errors without the key.',
				enforcedBy: ['src/lib/server/neon/client.test.ts', 'src/lib/server/neon/branches.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/neon/client.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'cache-usage-readings',
		label: 'Reading how much of the cache is used',
		kind: 'outside-service',
		from: 'The administration area of the v10r application',
		to: 'The management interface of the cache provider',
		carries: 'Usage numbers',
		answers: {
			remove: { standing: 'decided', answer: 'It works only when its key is set. The site runs without it.' },
			identify: {
				standing: 'decided',
				answer: 'The application sends a name and a fixed key. The provider shows a certificate.',
			},
			limit: {
				standing: 'missing',
				gap: 'Only numbers are read, but nothing here shows that the key could not do more.',
			},
			protect: {
				standing: 'enforced',
				answer: FIXED_ENCRYPTED_ADDRESS,
				enforcedBy: ['src/lib/server/monitoring/upstash.ts#fetchUpstashMetrics'],
			},
			contain: {
				standing: 'weak',
				answer: 'A failed reading shows as not available.',
				gap: 'The calls have no time limit of their own.',
				enforcedBy: ['src/lib/server/monitoring/upstash.ts#fetchUpstashMetrics'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: { standing: 'missing', gap: 'No test covers this reading.' },
		},
		keyExchange: CACHE_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/monitoring/upstash.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'storage-usage-readings',
		label: 'Reading how much file storage is used',
		kind: 'outside-service',
		from: 'The administration area of the v10r application',
		to: 'The statistics interface of the object storage provider',
		carries: 'Usage numbers',
		answers: {
			remove: { standing: 'decided', answer: 'Without its key the files are counted through the file store instead.' },
			identify: {
				standing: 'decided',
				answer: 'The application sends a token made for statistics. The provider shows a certificate.',
			},
			limit: {
				standing: 'weak',
				answer: 'The token is separate from the storage key.',
				gap: 'Nothing here shows that the token can only read statistics.',
				enforcedBy: ['src/lib/server/monitoring/r2.ts#fetchR2Metrics'],
			},
			protect: {
				standing: 'enforced',
				answer: FIXED_ENCRYPTED_ADDRESS,
				enforcedBy: ['src/lib/server/monitoring/r2.ts'],
			},
			contain: {
				standing: 'weak',
				answer: 'A failed reading shows as not available.',
				gap: 'The call has no time limit of its own.',
				enforcedBy: ['src/lib/server/monitoring/r2.ts#fetchR2Metrics'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: { standing: 'missing', gap: 'No test covers this reading.' },
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/monitoring/r2.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'crawler-visit-readings',
		label: 'Counting visits by crawlers',
		kind: 'outside-service',
		from: 'A scheduled job of the v10r application',
		to: 'The statistics interface of the hosting provider',
		carries: 'Counts of visits. Network addresses are not asked for',
		answers: {
			remove: { standing: 'decided', answer: 'It works only when its token is set. The site runs without it.' },
			identify: {
				standing: 'decided',
				answer: 'The application sends a token made for this count. The provider shows a certificate.',
			},
			limit: {
				standing: 'weak',
				answer: 'The number of calls in one run has a ceiling.',
				gap: 'Nothing here shows that the token can only read statistics.',
				enforcedBy: ['src/lib/server/crawler-census/census-take.test.ts'],
			},
			protect: {
				standing: 'enforced',
				answer: FIXED_ENCRYPTED_ADDRESS,
				enforcedBy: ['src/lib/server/crawler-census/vercel-insights.adapter.ts#readInsights'],
			},
			contain: {
				standing: 'enforced',
				answer: 'After a refusal the run stops asking. Addresses that appear in the answer are removed before storing.',
				enforcedBy: [
					'src/lib/server/crawler-census/request-fold.test.ts',
					'src/lib/server/crawler-census/census-take.test.ts',
				],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests cover the ceiling, refusals and the removal of addresses.',
				enforcedBy: ['src/lib/server/crawler-census/census-take.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/crawler-census/vercel-insights.adapter.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'payment-provider',
		label: 'Starting a test payment',
		kind: 'outside-service',
		from: 'The payment test of the v10r application',
		to: 'The payment provider',
		carries: 'The amount and the number of a test payment. Card numbers never pass through v10r',
		answers: {
			remove: {
				standing: 'enforced',
				answer: 'It is closed unless the payment test is set up, and never open on the public site.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#resolveStripeSandbox'],
			},
			identify: { standing: 'decided', answer: 'The application sends a fixed key. The provider shows a certificate.' },
			limit: {
				standing: 'enforced',
				answer: 'Only a key for tests is accepted. A key for real money is refused.',
				enforcedBy: ['src/lib/server/payments/stripe-sandbox.ts#isStripeSandboxKey'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The library of the provider uses an encrypted address. A repeated order creates no second payment.',
				enforcedBy: ['src/lib/server/payments/stripe.adapter.ts#createStripeSandboxProvider'],
			},
			contain: {
				standing: 'enforced',
				answer: 'No real money can move, and a lost answer leaves the payment open until it is known.',
				enforcedBy: ['src/lib/server/payments/stripe.adapter.ts#createStripeSandboxProvider'],
			},
			replace: KEY_WITH_NEXT_RELEASE,
			prove: {
				standing: 'enforced',
				answer: 'Tests refuse a live key and cover lost answers and repeated orders.',
				enforcedBy: [
					'src/lib/server/payments/stripe.adapter.test.ts',
					'src/lib/server/payments/stripe-sandbox.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: ['src/lib/server/payments/stripe.adapter.ts'], accepts: [], serves: [], browserHosts: [] },
	},
	{
		id: 'name-lookup',
		label: 'Looking up network names',
		kind: 'name-lookup',
		from: 'The v10r application',
		to: 'The name servers of the hosting provider',
		carries: 'The names of the servers that are called, and their addresses',
		answers: {
			remove: { standing: 'decided', answer: 'Every call to a named server needs it.' },
			identify: {
				standing: 'missing',
				gap: 'The answer of a name server is not proven to be genuine.',
			},
			limit: {
				standing: 'enforced',
				answer:
					'For addresses that people or other agents supply, an answer that points into an internal network is refused.',
				enforcedBy: ['src/lib/server/http/egress-address.ts#resolvePinnedAddress'],
			},
			protect: {
				standing: 'missing',
				gap: 'The question can be read and the answer changed on the way.',
			},
			contain: {
				standing: 'enforced',
				answer:
					'A false address fails the certificate check of the server. Supplied addresses are looked up once, and that one answer is used.',
				enforcedBy: ['src/lib/server/http/pinned-fetch.ts#fetchPinned'],
			},
			replace: {
				standing: 'decided',
				answer: 'The hosting provider runs the name servers. No key of ours is involved.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests try internal addresses and answers that change between two lookups.',
				enforcedBy: ['src/lib/server/http/egress-address.test.ts', 'src/lib/server/http/pinned-fetch.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/http/egress-address.ts', 'src/lib/server/name-check/sources/rdap.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'application-identity',
		label: 'Proof of who the application is',
		kind: 'outside-service',
		from: 'The v10r application and the separate Rust service',
		to: 'The hosting provider, which issues identity tokens and publishes the keys to check them',
		carries: 'A token that names the project and its environment, and public keys',
		answers: {
			remove: {
				standing: 'enforced',
				answer: 'It is off until both sides are configured. Until then nothing is sent or fetched.',
				enforcedBy: ['src/lib/server/showcases/external-service/targets.test.ts', 'services/runtime-lab/src/config.rs'],
			},
			identify: {
				standing: 'decided',
				answer: 'The provider gives the token only to the running application. The provider shows a certificate.',
			},
			limit: {
				standing: 'enforced',
				answer: 'The token is made out to one service, which accepts one project in one environment.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/vercel-identity.ts',
					'services/runtime-lab/src/caller_identity.rs',
				],
			},
			protect: {
				standing: 'weak',
				answer:
					'Keys are fetched only over an encrypted address, and the signature and expiry of every token are checked.',
				gap: 'A captured token can be sent again until it expires, at most two hours later.',
				enforcedBy: ['services/runtime-lab/src/issuer_keys.rs', 'services/runtime-lab/src/caller_identity.rs'],
			},
			contain: {
				standing: 'enforced',
				answer: 'Without a token nothing is sent, and without keys every token is refused. Only one showcase stops.',
				enforcedBy: [
					'src/lib/server/showcases/external-service/client.test.ts',
					'services/runtime-lab/src/issuer_keys.rs',
				],
			},
			replace: {
				standing: 'weak',
				answer:
					'A new key of the provider is picked up without a change here. Accepted signature methods are a setting.',
				gap: 'The signature method the provider plans next cannot be checked by the library yet.',
				enforcedBy: ['services/runtime-lab/src/issuer_keys.rs', 'services/runtime-lab/src/config.rs'],
			},
			prove: {
				standing: 'weak',
				answer: 'Tests with an issuer on the same machine cover every refusal.',
				gap: 'No token from the provider itself has been checked yet.',
				enforcedBy: ['services/runtime-lab/src/caller_identity.rs'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/server/showcases/external-service/vercel-identity.ts'],
			accepts: [],
			serves: [],
			browserHosts: [],
		},
	},
];
