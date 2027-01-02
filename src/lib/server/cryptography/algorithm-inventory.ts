/**
 * Every cryptographic algorithm and hash v10r uses or relies on. The rules behind the list and
 * the dated sources: `docs/blueprint/communication/replaceable-cryptography.md`.
 */

export type AlgorithmGroup =
	| 'key-exchange'
	| 'certificates'
	| 'tokens'
	| 'passkeys'
	| 'one-time-codes'
	| 'web-push'
	| 'stored-secrets'
	| 'internal-signatures'
	| 'provider-signatures'
	| 'hashes';

export type AlgorithmChooser = 'v10r' | 'library' | 'provider' | 'web-standard';

/**
 * `sound`: no known end date. `ending`: a published end date, or broken by a quantum computer.
 * `unknown`: nobody measured which algorithm is used. `not-security`: an attacker gains nothing
 * by breaking it.
 */
export type AlgorithmStatus = 'sound' | 'ending' | 'unknown' | 'not-security';

export type AlgorithmName =
	| 'X25519MLKEM768'
	| 'X25519'
	| 'ML-KEM'
	| 'ML-DSA'
	| 'ECDH (P-256)'
	| 'EdDSA (Ed25519)'
	| 'ES256 (P-256)'
	| 'ES384 (P-384)'
	| 'ES512 (P-521)'
	| 'RS256 (RSA)'
	| 'RSA'
	| 'AES-GCM'
	| 'XChaCha20-Poly1305'
	| 'ChaCha20-Poly1305'
	| 'HKDF'
	| 'PBKDF2-SHA-256'
	| 'HMAC-SHA-1'
	| 'HMAC-SHA-256'
	| 'SHA-1'
	| 'SHA-256'
	| 'SHA-384'
	| 'SHA-512'
	| 'FNV-1a'
	| 'CRC-32';

/** What a stored or sent value says about how it was made. `nothing` is a gap or a one-way digest. */
export type ValueNames = 'algorithm' | 'key' | 'format-version' | 'nothing';

export interface AlgorithmUse {
	readonly group: AlgorithmGroup;
	readonly purpose: string;
	/** Empty only when the status is `unknown`. */
	readonly algorithms: readonly AlgorithmName[];
	/** Files, and folders ending in `/`, from the repository root. */
	readonly places: readonly string[];
	readonly chosenBy: AlgorithmChooser;
	readonly status: AlgorithmStatus;
	readonly valueNames: ValueNames;
	readonly wayOut: string;
	/** Who has to move first. `null` when v10r can act alone. */
	readonly waitsFor: string | null;
}

export const ALGORITHM_USES = {
	'browser-key-exchange': {
		group: 'key-exchange',
		purpose: 'Agree on the key that encrypts traffic between a browser and the site.',
		algorithms: ['X25519MLKEM768', 'X25519'],
		places: ['vercel.json'],
		chosenBy: 'provider',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'The host states that it supports the hybrid X25519MLKEM768; a browser without it still gets X25519. Not measured.',
		waitsFor: 'the host, to end key exchange without ML-KEM, and older browsers, to stop needing it',
	},
	'database-key-exchange': {
		group: 'key-exchange',
		purpose: 'Agree on the key that encrypts traffic between the server and PostgreSQL or Redis.',
		algorithms: ['X25519MLKEM768', 'X25519'],
		places: ['src/lib/server/db/index.ts', 'src/lib/server/cache/index.ts'],
		chosenBy: 'provider',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'Both providers state support for the hybrid X25519MLKEM768. It is used only when the Node runtime offers it too. Not measured.',
		waitsFor: 'a measurement, then the providers, to refuse a connection without ML-KEM',
	},
	'other-service-key-exchange': {
		group: 'key-exchange',
		purpose: 'Agree on the key that encrypts traffic between the server and the graph, object, AI and mail services.',
		algorithms: [],
		places: [
			'src/lib/server/graph/',
			'src/lib/server/store/index.ts',
			'src/lib/server/ai/',
			'src/lib/server/notifications/',
		],
		chosenBy: 'provider',
		status: 'unknown',
		valueNames: 'algorithm',
		wayOut: 'Measure each service, then ask the ones without a hybrid or replace them.',
		waitsFor: 'a measurement, then each provider',
	},
	'simulated-devices': {
		group: 'key-exchange',
		purpose:
			'Let the simulated remote control and garage door recognize each other, agree on a key and seal each message.',
		algorithms: ['X25519', 'ML-KEM', 'HKDF', 'HMAC-SHA-256', 'SHA-256', 'ChaCha20-Poly1305'],
		places: ['crates/device-link/'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'format-version',
		wayOut:
			'Every message names its version, and a version stands for the whole set. Both ends need the new version; another one is refused. X25519 alone would end, together with ML-KEM it does not.',
		waitsFor: null,
	},
	'signed-updates': {
		group: 'internal-signatures',
		purpose: 'Let the simulated garage door check who made a firmware file before it runs it.',
		algorithms: ['ML-DSA', 'ES384 (P-384)', 'SHA-256'],
		places: ['crates/signed-update/'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'algorithm',
		wayOut:
			'The signature file states its format version and the id of the key, and holds one field per algorithm. A new pair needs a new format version, a library on the device that reads it, and a key change signed by the root key. P-384 alone would end, together with ML-DSA it does not.',
		waitsFor: null,
	},
	'showcase-key-agreement': {
		group: 'key-exchange',
		purpose:
			'Let a visitor watch two parties in their own browser agree on a key, seal a message and sign it. Protects nothing outside that page.',
		algorithms: ['X25519', 'HKDF', 'SHA-256', 'AES-GCM', 'ES384 (P-384)', 'SHA-384'],
		places: ['src/lib/showcases/crossings/browser-cryptography.ts'],
		chosenBy: 'v10r',
		status: 'ending',
		valueNames: 'nothing',
		wayOut: 'Change the code. No key or message outlives the page.',
		waitsFor: 'browsers, to offer ML-KEM and ML-DSA in Web Cryptography',
	},
	'server-certificates': {
		group: 'certificates',
		purpose: 'Prove to a browser or to the server that the other end owns its host name.',
		algorithms: [],
		places: ['vercel.json', 'src/lib/server/db/index.ts'],
		chosenBy: 'provider',
		status: 'unknown',
		valueNames: 'algorithm',
		wayOut:
			'The host replaces its certificates itself. A classical certificate cannot be used to read recorded traffic later.',
		waitsFor: 'certificate authorities and browsers, to issue and accept post-quantum certificates',
	},
	'access-tokens': {
		group: 'tokens',
		purpose: 'Sign the access tokens that MCP applications present, and check them on every request.',
		algorithms: ['ES512 (P-521)', 'EdDSA (Ed25519)'],
		places: ['src/lib/server/auth/protected-mcp-services.ts'],
		chosenBy: 'v10r',
		status: 'ending',
		valueNames: 'key',
		wayOut:
			'New tokens are signed with ES512. Ed25519 only checks tokens from before the change and can be removed 15 minutes after that deploy. The next algorithm takes the same path: `ACCESS_TOKEN_SIGNING_KEY` names the new one, the retiring one stays accepted until its tokens expire.',
		waitsFor: 'the sign-in library, to offer a post-quantum signature',
	},
	'service-caller-identity': {
		group: 'tokens',
		purpose: 'Let the separate Rust service check which deployment of the site is calling it.',
		algorithms: ['RS256 (RSA)', 'ES384 (P-384)'],
		places: [
			'services/runtime-lab/src/caller_identity.rs',
			'services/runtime-lab/src/config.rs',
			'services/runtime-lab/src/issuer_keys.rs',
		],
		chosenBy: 'provider',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'The service accepts only the algorithms it is configured for, RS256 unless told otherwise. ES384 needs a changed setting, ML-DSA needs a library that can check it.',
		waitsFor: 'the host, to sign its identity tokens with another algorithm, and the token library, to support ML-DSA',
	},
	'stored-token-digests': {
		group: 'tokens',
		purpose:
			'Recognize a refresh token, authorization code or client secret without storing it, and check PKCE (S256).',
		algorithms: ['SHA-256'],
		places: ['src/lib/server/auth/index.ts'],
		chosenBy: 'library',
		status: 'sound',
		valueNames: 'nothing',
		wayOut:
			'Change the library’s token storage option and let the stored tokens expire or ask people to connect again.',
		waitsFor: null,
	},
	'provider-identity-tokens': {
		group: 'tokens',
		purpose: 'Check the identity tokens Telegram and Google sign for a person who signs in with them.',
		algorithms: ['RS256 (RSA)', 'ES256 (P-256)', 'EdDSA (Ed25519)'],
		places: ['src/lib/server/auth/index.ts', 'src/lib/server/auth/telegram-sign-in.ts'],
		chosenBy: 'provider',
		status: 'ending',
		valueNames: 'key',
		wayOut: 'Accept the provider’s new algorithm beside the old one, then remove the old one.',
		waitsFor: 'each sign-in provider, to sign with something else',
	},
	'application-proofs': {
		group: 'tokens',
		purpose: 'Check what an MCP application signs with its own key, when it chooses to (client assertion or DPoP).',
		algorithms: ['EdDSA (Ed25519)', 'ES256 (P-256)', 'ES512 (P-521)', 'RS256 (RSA)', 'RSA'],
		places: ['src/lib/server/auth/index.ts'],
		chosenBy: 'library',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut: 'Narrow the library’s accepted list once the applications in use sign with something else.',
		waitsFor: 'the applications, and the library, to offer a post-quantum signature',
	},
	passkeys: {
		group: 'passkeys',
		purpose: 'Check that a person holds the private key of their passkey.',
		algorithms: ['EdDSA (Ed25519)', 'ES256 (P-256)', 'RS256 (RSA)'],
		places: ['src/lib/server/auth/index.ts'],
		chosenBy: 'web-standard',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'Offer the new algorithm first when a passkey is created, then ask each person to add a new passkey. An old one cannot be converted.',
		waitsFor: 'the WebAuthn specification, browsers, security keys and the server library',
	},
	'authenticator-app-codes': {
		group: 'one-time-codes',
		purpose: 'Compute the six digits an authenticator app shows.',
		algorithms: ['HMAC-SHA-1'],
		places: ['src/lib/server/auth/single-use-totp.ts'],
		chosenBy: 'web-standard',
		status: 'ending',
		valueNames: 'nothing',
		wayOut:
			'Ask each person to scan a new code made for SHA-256, or to use a passkey instead. The known attacks on SHA-1 do not apply to these codes.',
		waitsFor: 'authenticator apps, several of which ignore the algorithm in the code, and a library option',
	},
	'web-push-encryption': {
		group: 'web-push',
		purpose: 'Encrypt a notification so that the push service cannot read it (RFC 8291).',
		algorithms: ['ECDH (P-256)', 'HKDF', 'AES-GCM'],
		places: ['src/lib/server/notifications/channels/web-push.ts'],
		chosenBy: 'web-standard',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'Send with the new encoding to browsers that subscribe with it. Until then a message holds no personal data.',
		waitsFor: 'a successor of RFC 8291, browsers and the `web-push` library',
	},
	'web-push-sender': {
		group: 'web-push',
		purpose: 'Prove to the push service which site sends (VAPID, RFC 8292).',
		algorithms: ['ES256 (P-256)'],
		places: ['src/lib/server/notifications/channels/web-push.ts'],
		chosenBy: 'web-standard',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut: 'A new key pair needs a new subscription on every device, so change key and algorithm in one step.',
		waitsFor: 'a successor of RFC 8292 and the push services',
	},
	'provider-credentials': {
		group: 'stored-secrets',
		purpose:
			'Encrypt the stored keys of AI providers and name registries (256-bit key), and derive the key id each envelope names.',
		algorithms: ['AES-GCM', 'SHA-256'],
		places: ['src/lib/server/security/aes-gcm.ts'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'key',
		wayOut:
			'Add an envelope version for the new algorithm, keep opening the old one, and let the daily re-seal job move every row.',
		waitsFor: null,
	},
	'sign-in-secrets': {
		group: 'stored-secrets',
		purpose:
			'Encrypt the token signing key, authenticator app seeds, backup codes and the tokens of sign-in providers.',
		algorithms: ['XChaCha20-Poly1305', 'SHA-256'],
		places: ['src/lib/server/auth/index.ts'],
		chosenBy: 'library',
		status: 'sound',
		valueNames: 'nothing',
		wayOut:
			'Better Auth accepts a list of versioned secrets and then writes the version into each value. v10r passes one secret, so these values name no key yet.',
		waitsFor: 'the library, for another algorithm; the versioned secrets can be switched on today',
	},
	'session-cookies': {
		group: 'internal-signatures',
		purpose: 'Sign the session cookie and its five-minute copy.',
		algorithms: ['HMAC-SHA-256'],
		places: ['src/lib/server/auth/index.ts'],
		chosenBy: 'library',
		status: 'sound',
		valueNames: 'nothing',
		wayOut: 'A new algorithm or secret signs everybody out once.',
		waitsFor: 'the library, for another algorithm',
	},
	'purpose-keys-and-tickets': {
		group: 'internal-signatures',
		purpose:
			'Derive one key per purpose from the root secret, and sign upload tickets, tool results, pairing cookies and recovery codes.',
		algorithms: ['HMAC-SHA-256'],
		places: [
			'src/lib/server/security/subkey.ts',
			'src/lib/server/security/ticket.ts',
			'src/lib/server/analytics/confirm-token.ts',
			'src/lib/server/auth/account-recovery-codes.ts',
		],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'format-version',
		wayOut:
			'The version stands in the purpose label. A new label makes a new key: tickets expire within hours, recovery codes have to be issued again.',
		waitsFor: null,
	},
	'keyed-pseudonyms': {
		group: 'internal-signatures',
		purpose: 'Count a visitor, caller or address without storing it.',
		algorithms: ['HMAC-SHA-256', 'SHA-256'],
		places: [
			'src/lib/server/analytics/visitor.ts',
			'src/lib/server/analytics/consent.ts',
			'src/lib/server/auth/oauth-issuance-controls.ts',
			'src/lib/server/mcp/telemetry/client-key.ts',
		],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'nothing',
		wayOut: 'Change the code. Values are compared only within a day or a limit’s window, so old ones run out.',
		waitsFor: null,
	},
	'captcha-challenges': {
		group: 'internal-signatures',
		purpose: 'Make a browser work for a form, and sign the challenge it gets.',
		algorithms: ['PBKDF2-SHA-256', 'HMAC-SHA-256'],
		places: ['src/lib/server/abuse/altcha.ts'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'algorithm',
		wayOut: 'Name another algorithm of the library in the challenge. Open challenges expire within minutes.',
		waitsFor: null,
	},
	'payment-webhooks': {
		group: 'provider-signatures',
		purpose: 'Check that a payment event comes from Stripe.',
		algorithms: ['HMAC-SHA-256'],
		places: ['src/lib/server/payments/stripe.adapter.ts'],
		chosenBy: 'provider',
		status: 'sound',
		valueNames: 'format-version',
		wayOut: 'Update the Stripe library when Stripe adds a signature version.',
		waitsFor: 'Stripe',
	},
	'object-storage-requests': {
		group: 'provider-signatures',
		purpose: 'Sign requests and upload addresses for object storage (AWS Signature Version 4).',
		algorithms: ['HMAC-SHA-256', 'SHA-256'],
		places: ['src/lib/server/store/index.ts'],
		chosenBy: 'provider',
		status: 'sound',
		valueNames: 'algorithm',
		wayOut: 'Update the storage library when the provider accepts another signature.',
		waitsFor: 'the storage provider',
	},
	'local-package-signatures': {
		group: 'provider-signatures',
		purpose: 'Check who released the local MCP package, and that no file of it changed.',
		algorithms: ['EdDSA (Ed25519)', 'SHA-256', 'SHA-512'],
		places: ['mcp/local/'],
		chosenBy: 'v10r',
		status: 'ending',
		valueNames: 'algorithm',
		wayOut:
			'Release with a second signature by a new key, accept both, then stop accepting the old one. Installed launchers have to be updated first.',
		waitsFor:
			'the Node versions people install the package with, to check the post-quantum signature OpenSSH can already make',
	},
	'secret-comparison': {
		group: 'hashes',
		purpose: 'Compare a presented secret in constant time. The digests are never stored.',
		algorithms: ['SHA-256'],
		places: ['src/lib/server/security/secret-compare.ts'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'nothing',
		wayOut: 'Change the code. Nothing stored depends on it.',
		waitsFor: null,
	},
	'one-time-secret-digests': {
		group: 'hashes',
		purpose: 'Recognize a sign-in code, session or address without storing or logging it.',
		algorithms: ['SHA-256'],
		places: [
			'src/lib/server/auth/device-sign-in-code.ts',
			'src/lib/server/auth/revocation.ts',
			'src/lib/server/abuse/rate-limit/per-email.ts',
			'src/lib/server/showcases/cross-device/',
			'src/routes/[[locale=locale]]/account/security/+page.server.ts',
		],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'nothing',
		wayOut: 'Change the code. The stored digests live for minutes or days and then run out.',
		waitsFor: null,
	},
	'approval-bindings': {
		group: 'hashes',
		purpose: 'Tie a person’s approval to the exact arguments, tool and peer it was given for.',
		algorithms: ['SHA-256'],
		places: ['src/lib/server/a2a/', 'src/lib/server/ai/', 'src/lib/server/external-operations/'],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'nothing',
		wayOut: 'Change the code. An open approval no longer matches and has to be given again.',
		waitsFor: null,
	},
	'content-fingerprints': {
		group: 'hashes',
		purpose: 'Notice a changed or damaged file, model, document or download, and find equal content.',
		algorithms: ['SHA-256'],
		places: [
			'src/lib/asset-production/',
			'src/lib/components/3d/ModelViewer.svelte',
			'src/lib/experiences/',
			'src/lib/showcases/read-aloud/',
			'src/lib/workspace/',
			'src/lib/server/asset-production/',
			'src/lib/server/db/content-hash.ts',
			'src/lib/server/mcp/modeling/',
			'src/lib/server/name-check/check.ts',
			'src/lib/server/patterns/agent-skill-discovery.ts',
			'src/lib/server/perf/',
			'src/lib/server/retrieval/',
		],
		chosenBy: 'v10r',
		status: 'sound',
		valueNames: 'algorithm',
		wayOut:
			'Write a new field beside `sha256` and compute it from the content. A person’s own project folder keeps the old field until it is saved again.',
		waitsFor: null,
	},
	'browser-script-integrity': {
		group: 'hashes',
		purpose: 'Let a browser run only the exact script that was published.',
		algorithms: ['SHA-384', 'SHA-256'],
		places: ['src/lib/experiences/package-browser.ts', 'vite.config.ts'],
		chosenBy: 'web-standard',
		status: 'sound',
		valueNames: 'algorithm',
		wayOut: 'The standard allows SHA-256, SHA-384 and SHA-512 side by side. Publish both, then drop the old one.',
		waitsFor: null,
	},
	'short-build-identifiers': {
		group: 'hashes',
		purpose: 'Give a colour or control in the source a short name that survives moving lines.',
		algorithms: ['SHA-1'],
		places: ['src/lib/color-literals.ts', 'src/lib/native-controls.ts'],
		chosenBy: 'v10r',
		status: 'not-security',
		valueNames: 'nothing',
		wayOut: 'Change the code and write the lists of exceptions again.',
		waitsFor: null,
	},
	checksums: {
		group: 'hashes',
		purpose: 'Compare geometry, and fill the checksum field of a ZIP file. Anyone can forge either.',
		algorithms: ['FNV-1a', 'CRC-32'],
		places: ['src/lib/experiences/', 'src/lib/workspace/stored-zip.ts'],
		chosenBy: 'v10r',
		status: 'not-security',
		valueNames: 'algorithm',
		wayOut: 'Change the code for geometry. The ZIP format fixes CRC-32.',
		waitsFor: null,
	},
} as const satisfies Record<string, AlgorithmUse>;

export type AlgorithmUseId = keyof typeof ALGORITHM_USES;
