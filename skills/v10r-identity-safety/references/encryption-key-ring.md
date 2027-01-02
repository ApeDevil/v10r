# Encryption key ring

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** deep · **Maturity (derived):** demonstrated · 3/5 invariants verified, 2 partial · **Risk:** medium — dropping a previous key before the sweep ran makes the secrets it sealed undecryptable; the failed sweep and the admin pages' undecryptable status say so

Stored credentials are AES-256-GCM envelopes that name the key sealing them (a derived key id), opened by a ring of current and previous keys, so rotating ENCRYPTION_KEY is a ring change plus a re-seal sweep with a compare-and-swap on the envelope — never a mass re-entry of secrets.

**When to use:** Use when the app stores third-party credentials or other secrets encrypted under a deployment key that must be rotatable.

**Capabilities:** key rotation · credentials at rest · envelope encryption · re-encryption sweep · key id

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/encryption-key-ring)

**Needs:** required relational-db, scheduler

## Avoid when

- The secrets can live in a managed KMS or secret store that does the envelope encryption and rotation for you
- Nothing is stored encrypted — the only secrets are environment variables the platform already manages

## Alternatives

- **KMS envelope encryption (a data key per secret wrapped by a KMS key)** — prefer when the key must be unreachable from the application process, or compliance requires audited key use
- **A database key-version column beside each ciphertext** — prefer when the envelope format cannot change, e.g. a third-party reader parses it

## Docs

- `docs/blueprint/security/key-ring.md#encryption-key-ring` — Envelope format, the ring, the re-seal sweep and its compare-and-swap ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/security/key-ring.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/security/key-ring.md))
- `docs/blueprint/security/key-ring.md#rotation` — The four-step operator runbook ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/security/key-ring.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/security/key-ring.md))

## Code

- `src/lib/server/security/aes-gcm.ts` — v3:<kid> envelope bound to its record, parseKeyRing, openEnvelope (stale), resealEnvelope, openSecret ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/aes-gcm.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/aes-gcm.ts))
- `src/lib/server/security/encryption-key.ts` — The one ENCRYPTION_KEY / ENCRYPTION_KEY_PREVIOUS read ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/encryption-key.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/encryption-key.ts))
- `src/lib/server/security/envelope-reseal.ts` — The shared re-seal loop over owner-supplied rows ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/envelope-reseal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/envelope-reseal.ts))
- `src/lib/server/jobs/encryption-reseal.ts` — The daily sweep; fails loudly on an unreadable envelope ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/encryption-reseal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/encryption-reseal.ts))
- `src/lib/server/db/ai/provider-connections.ts` — replaceProviderKeyEnvelope: compare-and-swap on the envelope ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/ai/provider-connections.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/ai/provider-connections.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/security/aes-gcm.test.ts` (1 selected test group) — verifies (passed, current) · covers sealed-under-current-key (partly), undecryptable-reported-kept (partly), opens-for-its-record · claims: A pre-ring legacy vector opens with the ring and is reported stale; an envelope whose named key left the ring never yields plaintext; a tampered ciphertext is refused. parseEncryptionKey and parseKeyRing reject short, non-hex, placeholder and repeated keys. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/aes-gcm.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/aes-gcm.test.ts))
- unit-test `src/lib/server/security/aes-gcm.test.ts` (1 selected test group) — partially verifies (passed, current) · covers sealed-under-current-key (partly), reseal-preserves-secret (partly), undecryptable-reported-kept (partly) · claims: resealEnvelope returns null for a current envelope, and the sweep counts a lost race (swap returning false) as not re-sealed. Every byte of a secret survives a rotation and back, a leading byte order mark and bytes that are no text included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/aes-gcm.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/aes-gcm.test.ts))
- db-test `src/lib/server/db/name-check/source-connections.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers reseal-preserves-secret (partly) · claims: listNameSourceSecretEnvelopes lists only rows holding an envelope. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/name-check/source-connections.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/name-check/source-connections.pglite.test.ts))
- db-test `src/lib/server/db/name-check/source-connections.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: saveNameSourceConnection inserts at version 1, stores the ciphertext as given, keeps/replaces/clears the secret, and reports a conflict on a stale or concurrent first insert without touching the saved row. CHECK constraints (23514) refuse EUIPO-only fields on another vendor and a plain-http EUIPO host. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/name-check/source-connections.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/name-check/source-connections.pglite.test.ts))
- db-test `src/lib/server/jobs/encryption-reseal.pglite.test.ts` — verifies (passed, current) · covers sealed-under-current-key (partly), reseal-preserves-secret, undecryptable-reported-kept · claims: After one sweep the new key alone opens every secret; with a key dropped too early the job fails, still moves the rest, and recovers once the key returns. A credential whose write fails stays as it was, and the next run moves it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/encryption-reseal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/encryption-reseal.pglite.test.ts))
- db-test `src/lib/server/jobs/encryption-key-exposure.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers keys-never-persisted (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/encryption-key-exposure.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/encryption-key-exposure.pglite.test.ts))

## Invariants

- `sealed-under-current-key` [partially verified] Every new envelope is sealed under the current key and names it by a derived key id.
- `keys-never-persisted` [partially verified] No key of the ring is stored in the database or sent to a client.
- `reseal-preserves-secret` [verified] The re-seal sweep never changes a secret's plaintext, version or updatedAt, and swaps only the envelope it read.
- `undecryptable-reported-kept` [verified] An envelope no key opens is reported as undecryptable, never overwritten or deleted.
- `opens-for-its-record` [verified] A bound envelope opens only for the record it was sealed for.

## Emulation notes

- Derive the key id from the key (a truncated hash) instead of letting operators name keys — a mislabelled key is then impossible.
- Keep reading the pre-ring envelope format by trying every key, and count it as stale so the sweep migrates it.
- Make the sweep fail after re-sealing what it can when some envelope opens under no key: that failed run is the signal not to drop the previous key yet.
- AES-GCM with random IVs allows about 2^32 encryptions per key: far more than stored credentials reach, a rotation schedule for anything that seals per request.
- Pass the table column and row key as additional authenticated data: a copied envelope then opens nowhere else. It does not notice an older envelope of the same row put back.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Jobs and scheduling](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/job-scheduling.md) — Rotation is a ring change plus a re-seal sweep that runs as a registered job; any scheduled-job runner satisfies it.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Secure open-source project](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/open-source-project.md)
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md)
- [Replaceable cryptography](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/replaceable-cryptography.md)


---

_Machine-readable record: `encryption-key-ring` in `pattern-library/registry.json`._
