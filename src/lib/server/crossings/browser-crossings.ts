import type { CrossingAnswer, CrossingContract } from './crossing-contract.ts';
import { SITE_KEY_EXCHANGE, UNKNOWN_KEY_EXCHANGE } from './provider-key-exchange.ts';

const ENCRYPTED_SITE: CrossingAnswer = {
	standing: 'enforced',
	answer:
		'Browsers are told to use only encrypted connections to the site for two years. State-changing requests from other sites are refused.',
	enforcedBy: ['src/lib/server/security/page-security-headers.ts', 'src/lib/server/security/csrf.ts#needsCsrf'],
};

export const BROWSER_CROSSINGS: readonly CrossingContract[] = [
	{
		id: 'site-visit',
		label: 'A visitor reading the site',
		kind: 'browser',
		from: 'The browser of any visitor',
		to: 'The v10r application',
		carries: 'Pages, form entries, and reading statistics without an account',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'This is the site itself. Most public pages are files and run no server code.',
			},
			identify: {
				standing: 'decided',
				answer: 'Nobody is identified. A solved puzzle on sign-in forms slows down automated callers and names no one.',
			},
			limit: {
				standing: 'enforced',
				answer: 'Requests are counted per address, and a page may load scripts and data only from listed places.',
				enforcedBy: ['src/lib/server/http/rate-limit.ts#createLimiter', 'vite.config.ts'],
			},
			protect: ENCRYPTED_SITE,
			contain: {
				standing: 'enforced',
				answer:
					'A page cannot be framed by another site, and a forged visit report only spoils its own statistics row.',
				enforcedBy: [
					'src/lib/server/security/page-security-headers.ts',
					'src/lib/server/analytics/confirm-token.ts#verifyConfirmToken',
				],
			},
			replace: {
				standing: 'decided',
				answer:
					'The hosting provider issues and renews the site certificate. The key behind visit reports has its own override.',
			},
			prove: {
				standing: 'weak',
				answer: 'Tests cover request forgery, allowed script hashes and visit reports.',
				gap: 'No test looks at the encryption of the deployed site.',
				enforcedBy: [
					'src/lib/server/security/csrf.test.ts',
					'src/lib/server/security/csp-script-hash.gate.test.ts',
					'src/lib/server/analytics/confirm-token.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [
				'src/lib/analytics/transport.ts',
				'src/lib/components/composites/notifications/mark-read.ts',
				'src/lib/read-aloud/voice-assistance.ts',
			],
			accepts: [
				'src/hooks.server.ts',
				'src/lib/server/analytics/confirm-token.ts#verifyConfirmToken',
				'src/routes/api/analytics/journey/confirm/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'account-session',
		label: 'A signed-in account',
		kind: 'browser',
		from: 'The browser of a signed-in person',
		to: 'The v10r application',
		carries: 'A session cookie, everything the account may read or change, and short-lived tickets for single actions',
		answers: {
			remove: { standing: 'decided', answer: 'Needed for accounts. Public pages work without it.' },
			identify: {
				standing: 'enforced',
				answer:
					'A random session token in a cookie is looked up on the server. A ticket names the person it was issued to.',
				enforcedBy: [
					'src/lib/server/auth/session.adapter.ts#readRequestSession',
					'src/lib/server/store/blog/mutations.ts#verifyUploadTicket',
				],
			},
			limit: {
				standing: 'enforced',
				answer: 'Each endpoint checks who may use it. Sensitive changes ask for a fresh proof.',
				enforcedBy: ['src/lib/server/http/guards.ts#guardApiUser', 'src/lib/server/auth/step-up.ts#requireStepUp'],
			},
			protect: ENCRYPTED_SITE,
			contain: {
				standing: 'weak',
				answer: 'Ending a session refuses it on other servers too. Sessions end after seven days and tickets sooner.',
				gap: 'A stolen cookie works from another browser until it is ended. The paired-browser cookie cannot be withdrawn early, but it only labels visits.',
				enforcedBy: ['src/lib/server/auth/revocation.ts#stampRevocation'],
			},
			replace: {
				standing: 'weak',
				answer: 'Each ticket key is derived for one purpose and can be replaced alone.',
				gap: 'Replacing the root secret signs everybody out. There is no period in which the old and the new one both work.',
				enforcedBy: ['src/lib/server/security/subkey.ts#deriveSubkey'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests drive real sessions through the guards and check that every endpoint declares who may use it.',
				enforcedBy: [
					'src/lib/server/auth/authorization-boundary.pglite.test.ts',
					'src/lib/server/security/authz-coverage.gate.test.ts',
					'src/lib/server/auth/revocation.test.ts',
					'src/lib/server/security/ticket.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/hooks.server.ts',
				'src/lib/server/pairing/cookie.ts#verifyOwnerCookie',
				'src/lib/server/store/blog/mutations.ts#verifyUploadTicket',
				'src/routes/api/blog/assets/confirm/+server.ts',
				'src/lib/server/ai/ag-ui/tool-result-ticket.ts#checkToolResultTicket',
				'src/lib/server/ai/ag-ui/run-input.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'sign-in-proof',
		label: 'Proving who you are',
		kind: 'browser',
		from: 'The browser of a person signing in',
		to: 'The v10r application',
		carries: 'Passkey answers, sign-in links and codes, recovery codes, and the code that joins two devices',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'There is no password to send or to steal. One of these proofs is needed to sign in.',
			},
			identify: {
				standing: 'enforced',
				answer:
					'A passkey signs a fresh challenge. Every other proof is a secret that was given to one person or one browser.',
				enforcedBy: [
					'src/lib/server/auth/index.ts',
					'src/lib/server/auth/account-recovery-codes.ts#findAccountRecoveryCode',
				],
			},
			limit: {
				standing: 'enforced',
				answer: 'Attempts are counted per address, and a pairing code is refused after five wrong tries.',
				enforcedBy: [
					'src/lib/server/auth/auth-rate-limit.ts#authRateLimitBucket',
					'src/lib/server/pairing/codes.ts#MAX_ATTEMPTS',
				],
			},
			protect: {
				standing: 'weak',
				answer: 'Links and codes live for minutes and work once.',
				gap: 'A link or code can be passed on by a person who is tricked into it. Only a passkey is bound to the site.',
				enforcedBy: [
					'src/lib/server/auth/account-recovery-codes.ts#spendAccountRecoveryCode',
					'src/lib/server/auth/single-use-totp.ts',
				],
			},
			contain: {
				standing: 'enforced',
				answer:
					'Only digests of recovery codes and device secrets are stored. A sign-in by recovery code counts as weaker proof.',
				enforcedBy: [
					'src/lib/server/auth/account-recovery-codes.ts#accountRecoveryCodeDigest',
					'src/lib/server/auth/step-up.ts#recordAccountRecovery',
				],
			},
			replace: {
				standing: 'enforced',
				answer: 'A person can add and remove passkeys and replace the recovery codes, but never the last way in.',
				enforcedBy: [
					'src/lib/server/auth/account-recovery-codes.ts#replaceAccountRecoveryCodes',
					'src/lib/server/auth/ways-in.ts',
				],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests run each way of signing in against a database, including reuse and expiry.',
				enforcedBy: [
					'src/lib/server/auth/device-sign-in.pglite.test.ts',
					'src/lib/server/auth/email-sign-in.pglite.test.ts',
					'src/lib/server/auth/single-use-totp.pglite.test.ts',
					'src/lib/server/auth/ways-in.pglite.test.ts',
					'src/lib/server/pairing/codes.pglite.test.ts',
				],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/auth/account-recovery-session.ts#issueAccountRecoverySession',
				'src/routes/[[locale=locale]]/auth/recovery/+page.server.ts',
				'src/lib/server/auth/device-sign-in.ts#cancelDeviceSignIn',
				'src/routes/api/device-sign-in/device-sign-in-request.ts#browserSecretOf',
				'src/routes/api/device-sign-in/+server.ts',
				'src/routes/api/device-sign-in/session/+server.ts',
				'src/lib/server/pairing/codes.ts#claimPairingCode',
				'src/routes/[[locale=locale]]/pair/[code]/+page.server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'demo-device-transfer',
		label: 'Showcase: moving a session to another device',
		kind: 'browser',
		from: 'Two browsers of one visitor',
		to: 'The v10r application',
		carries: 'A demonstration account that holds nothing, and the code that joins the two browsers',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'It is a demonstration. Demo accounts reach no real account and are deleted after two hours.',
			},
			identify: {
				standing: 'enforced',
				answer: 'Each browser holds its own random secret, and the person compares a six-digit code on both.',
				enforcedBy: [
					'src/lib/server/showcases/cross-device/demo-sessions.ts#resolveSession',
					'src/lib/server/showcases/cross-device/session-transfer.ts#claimTransfer',
				],
			},
			limit: {
				standing: 'enforced',
				answer: 'Requests, live accounts, sessions and wrong codes all have a ceiling.',
				enforcedBy: [
					'src/lib/server/showcases/cross-device/config.ts#MAX_WRONG_CODES',
					'src/lib/server/showcases/cross-device/config.ts#MAX_LIVE_DEMO_ACCOUNTS',
				],
			},
			protect: ENCRYPTED_SITE,
			contain: {
				standing: 'enforced',
				answer: 'Only digests of the secrets are stored, and a transfer ends after three minutes.',
				enforcedBy: [
					'src/lib/server/showcases/cross-device/demo-secret.ts#digestOf',
					'src/lib/server/showcases/cross-device/config.ts#TRANSFER_TTL_MS',
				],
			},
			replace: {
				standing: 'enforced',
				answer: 'Every transfer creates new secrets, and a visitor can end a session of the demo account.',
				enforcedBy: ['src/lib/server/showcases/cross-device/demo-sessions.ts#revokeSiblingSession'],
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests run the transfer with reuse, wrong codes and expiry.',
				enforcedBy: ['src/lib/server/showcases/cross-device/session-transfer.pglite.test.ts'],
			},
		},
		keyExchange: SITE_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [
				'src/lib/server/showcases/cross-device/demo-sessions.ts#resolveSession',
				'src/routes/api/showcases/cross-device/cross-device-request.ts#receiverSecretOf',
				'src/routes/api/showcases/cross-device/receiver/+server.ts',
				'src/routes/api/showcases/cross-device/receiver/session/+server.ts',
			],
			serves: [],
			browserHosts: [],
		},
	},
	{
		id: 'browser-object-storage',
		label: 'The browser and the file store',
		kind: 'browser',
		from: 'The browser of a visitor or an author',
		to: 'The object storage provider',
		carries: 'Uploaded and downloaded files, each through an address that is signed for one file',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Sending large files through the application would cost more and add a step that can fail.',
			},
			identify: {
				standing: 'enforced',
				answer:
					'The application signs an address for one file after checking the request. Whoever holds it can use it.',
				enforcedBy: ['src/lib/server/store/blog/mutations.ts#generateBlogUploadUrl'],
			},
			limit: {
				standing: 'enforced',
				answer: 'An address covers one file and one action for minutes. Private files are outside the public area.',
				enforcedBy: [
					'src/lib/server/store/guards.ts#assertShowcaseKey',
					'src/lib/server/store/config.ts#PRESIGNED_URL_EXPIRY',
				],
			},
			protect: {
				standing: 'weak',
				answer: 'The signature covers the file and the action, and the signed addresses are encrypted ones.',
				gap: 'A signed address can be used again until it expires.',
				enforcedBy: ['src/lib/server/store/index.ts#createStorageClient'],
			},
			contain: {
				standing: 'enforced',
				answer: 'A leaked address opens one file until it expires. The storage key never reaches the browser.',
				enforcedBy: ['src/lib/server/store/config.ts#PRESIGNED_URL_EXPIRY'],
			},
			replace: {
				standing: 'decided',
				answer: 'Replacing the storage key withdraws every address that was signed with it.',
			},
			prove: {
				standing: 'enforced',
				answer: 'Tests cover who gets an address, for how long and for which files.',
				enforcedBy: [
					'src/lib/server/store/blog/upload-issuance.test.ts',
					'src/lib/server/store/guards.test.ts',
					'src/lib/server/showcases/store/queries.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: [], accepts: [], serves: [], browserHosts: ['*.r2.cloudflarestorage.com'] },
	},
	{
		id: 'browser-map-data',
		label: 'Map pictures in the browser',
		kind: 'browser',
		from: 'The browser of a visitor to a page with a map',
		to: 'Two public map services',
		carries: 'The map area that is shown, and the network address of the visitor',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'Only pages with a map use it. Serving the map from the site would cost storage and traffic.',
			},
			identify: {
				standing: 'decided',
				answer: 'The browser checks the certificate of the service. The visitor is not named.',
			},
			limit: {
				standing: 'enforced',
				answer: 'The page may reach only the listed map services.',
				enforcedBy: ['vite.config.ts'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The content policy lists encrypted addresses only.',
				enforcedBy: ['vite.config.ts'],
			},
			contain: {
				standing: 'decided',
				answer: 'A false or missing map leaves the rest of the page working. Map data is drawn and never run.',
			},
			replace: {
				standing: 'decided',
				answer: 'No key is used. Another service needs a changed address and a changed content policy.',
			},
			prove: {
				standing: 'weak',
				answer: 'A test compares the content policy with this list.',
				gap: 'Nothing checks that the map data is what the service meant to send.',
				enforcedBy: ['src/lib/server/crossings/crossings.gate.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: { opens: [], accepts: [], serves: [], browserHosts: ['basemaps.cartocdn.com', 'maplibre.org'] },
	},
	{
		id: 'browser-voice-download',
		label: 'Downloading a voice to the browser',
		kind: 'browser',
		from: 'The browser of a visitor who asks for a voice',
		to: 'Two public file services',
		carries: 'Voice files, and the network address of the visitor',
		answers: {
			remove: {
				standing: 'decided',
				answer: 'It starts only when the visitor asks. The voices built into the device need no download.',
			},
			identify: {
				standing: 'weak',
				answer: 'The voice file must match a digest that is written in the code.',
				gap: 'The small settings file beside it has no recorded digest. Its content is only checked for shape.',
				enforcedBy: ['src/lib/showcases/read-aloud/provisioning.ts#downloadArtifact'],
			},
			limit: {
				standing: 'enforced',
				answer: 'Only the listed services may be reached, and each file has a largest size.',
				enforcedBy: [
					'src/lib/showcases/read-aloud/voice-manifest.ts#PROVISIONED_VOICE_HOSTS',
					'src/lib/showcases/read-aloud/provisioning.ts#readCapped',
				],
			},
			protect: {
				standing: 'weak',
				answer: 'Downloads are encrypted, and a changed voice file fails its digest and is not used.',
				gap: 'A changed settings file would be noticed only when its shape is wrong.',
				enforcedBy: ['src/lib/showcases/read-aloud/provisioning.ts#artifactDigest'],
			},
			contain: {
				standing: 'decided',
				answer: 'Without the download the page still reads aloud with the voices of the device.',
			},
			replace: { standing: 'decided', answer: 'No key is used. A new voice file needs its digest in the code.' },
			prove: {
				standing: 'enforced',
				answer: 'Tests feed changed, oversized and missing files to the download.',
				enforcedBy: [
					'src/lib/showcases/read-aloud/provisioning.test.ts',
					'src/lib/showcases/read-aloud/voice-manifest.test.ts',
				],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: ['src/lib/showcases/read-aloud/voice-demo.ts'],
			accepts: [],
			serves: [],
			browserHosts: [
				'api.github.com',
				'huggingface.co',
				'cas-bridge.xethub.hf.co',
				'cdn-lfs.hf.co',
				'cdn-lfs-us-1.hf.co',
			],
		},
	},
	{
		id: 'browser-account-pictures',
		label: 'Account pictures from sign-in providers',
		kind: 'browser',
		from: 'The browser of a signed-in person',
		to: 'The picture servers of two sign-in providers',
		carries: 'A profile picture, and the network address of the person who looks at it',
		answers: {
			remove: {
				standing: 'missing',
				gap: 'The pictures could be copied into the own file store. Today the browser asks the provider each time.',
			},
			identify: { standing: 'decided', answer: 'The browser checks the certificate of the provider.' },
			limit: {
				standing: 'enforced',
				answer: 'Only these servers may supply pictures, and only as pictures.',
				enforcedBy: ['vite.config.ts'],
			},
			protect: {
				standing: 'enforced',
				answer: 'The content policy lists encrypted addresses only.',
				enforcedBy: ['vite.config.ts'],
			},
			contain: { standing: 'decided', answer: 'A missing picture leaves the account page working.' },
			replace: { standing: 'decided', answer: 'No key is used. A person can upload an own picture instead.' },
			prove: {
				standing: 'weak',
				answer: 'A test compares the content policy with this list.',
				gap: 'Nothing shows what the provider learns from each request.',
				enforcedBy: ['src/lib/server/crossings/crossings.gate.test.ts'],
			},
		},
		keyExchange: UNKNOWN_KEY_EXCHANGE,
		code: {
			opens: [],
			accepts: [],
			serves: [],
			browserHosts: ['avatars.githubusercontent.com', 'lh3.googleusercontent.com'],
		},
	},
];
