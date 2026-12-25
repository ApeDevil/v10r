/**
 * The security primitives other domains are allowed to reach for.
 *
 * Two families live here. The keyed constructions over `BETTER_AUTH_SECRET` — derive a
 * purpose-separated subkey, or MAC a set of server-chosen facts for a bounded time.
 * Every domain that signs something — analytics visitor hashes, analytics confirm
 * tokens, blog upload tickets, the debug-owner pairing cookie — reaches
 * one implementation through this barrel rather than by file. And authenticated
 * encryption under the `ENCRYPTION_KEY` ring for credentials at rest (AI provider keys,
 * name-check vendor secrets): `aes-gcm.ts` takes the ring as an argument so the bare-Bun
 * ingest scripts can reach it by relative path, and `encryption-key.ts` is the single
 * environment read that supplies it inside the app.
 *
 * Two neighbours are deliberately NOT re-exported:
 *
 *  - `config.ts` is a policy leaf. Taking `HSTS_MAX_AGE` through a barrel would drag
 *    this module's whole graph behind a single constant, which is exactly what the
 *    architecture gate's policy-leaf exemption for `config.ts` files exists to avoid.
 *  - `csrf.ts` is consumed only by the composition root (`hooks.server.ts`), so it has
 *    no cross-domain surface to publish.
 */
export {
	type CredentialLocation,
	decryptAesGcm,
	EncryptionError,
	type EncryptionErrorKind,
	type EncryptionKeyRing,
	encryptAesGcm,
	type KeyStatus,
	openSecret,
} from './aes-gcm';
export { getEncryptionKeyRing } from './encryption-key';
export { type ResealOutcome, resealEnvelopes } from './envelope-reseal';
export { secretsEqual } from './secret-compare';
export { deriveSubkey, resetSubkeyCache, SUBKEY_PURPOSES, type SubkeyPurpose } from './subkey';
export { signTicket, type TicketCheck, type TicketFields, verifyTicket } from './ticket';
