# Key ring

How v10r keeps credentials at rest — AI provider API keys and name-check vendor secrets —
so that the key sealing them can be rotated without losing a single one.

## Encryption key ring

**Problem.** A secret encrypted under one deployment key is only as durable as that key. An
envelope that does not say which key sealed it ties every stored secret to the key in the
environment at read time: replace the key and every envelope becomes unreadable, so the only
"rotation" is re-entering every credential by hand. Teams therefore never rotate, and a
leaked key stays valid forever.

**Method.** Three pieces, each in one place:

| Piece | Where | What it does |
|---|---|---|
| Envelope names its key | `security/aes-gcm.ts` | `v3:<kid>:base64(nonce):base64(ciphertext‖tag)`, AES-256-GCM, 12-byte random nonce. `kid` = first 8 hex chars of SHA-256 over the raw key — derived, so no operator names a key and none can be mislabelled |
| Envelope belongs to one record | `providerKeyLocation`, `sourceSecretLocation` | The table column and the row's key (`CredentialLocation`) are GCM additional data: authenticated, never stored. The reader states the record it asked for, so an envelope copied to another row or table does not open |
| A ring, not a key | `security/encryption-key.ts` | `ENCRYPTION_KEY` seals; `ENCRYPTION_KEY_PREVIOUS` (comma-separated) only opens. Every key is validated at boot (placeholders, duplicates). The one environment read; the bare-Bun scripts build the same ring with `tryParseKeyRing` |
| Re-seal sweep | `jobs/encryption-reseal.ts` | Daily: opens every envelope, re-seals the stale ones under the current key, and swaps each in with a compare-and-swap on the envelope itself |

Opening picks the key by `kid`. Two older formats still open and count as stale: `v2:<kid>:…`,
which names no record, and the form from before the ring, which has no `kid` either and is
opened by trying each key. A bound envelope relabelled as an older one does not open. `openSecret` answers
`none` · `ready` · `undecryptable` plus `stale`, never throws, so the admin pages can show a
key that left the ring too early instead of failing.

**Why compare-and-swap on the envelope.** The re-seal changes how a secret is sealed, not the
secret. Bumping the row's `version` would make an administrator's open form conflict for no
reason; not checking anything would let the sweep overwrite a key the administrator just
saved. `UPDATE … SET ciphertext = $new WHERE id = $id AND ciphertext = $old` does neither: a
save that lands first makes the swap match nothing, and that row is already on the current key.

**Invariants.**
- Every new envelope is sealed under `ENCRYPTION_KEY` and names it.
- A bound envelope opens only for the record it was sealed for. Another record's envelope is
  `undecryptable`, like one whose key is missing.
- No key of the ring is ever stored in the database or sent to a client.
- The sweep never changes a byte of a secret, nor its `version` or `updatedAt`: it seals the
  opened bytes again and never decodes them.
- An envelope no key opens is reported (`undecryptable`, a failed sweep run), never
  overwritten or deleted.

**Limits.** Binding stops credentials being swapped between records. It does not notice an
older envelope of the same record put back, nor a changed EUIPO `token_url` beside an intact
secret. Until every envelope is `v3`, an unbound one can still be copied; the sweep then binds
it to the row it finds it in.

**Do not use** a ring as a substitute for a KMS when the threat is a compromised host: the
keys still live in the deployment's environment. Use a KMS or envelope encryption with a
key-encryption key when keys must be unreachable from the application process.

## Binding stored envelopes

For ApeDevil, after deploying the release that writes `v3`. No schema change.

1. Before the sweep, check in the admin pages that every saved connection passes its test: the
   sweep binds each secret to the row it is in.
2. Run `encryption-reseal` from `/admin/jobs`, or leave it to the daily sweep. Repeat once the
   old release serves nothing, until it reports `0`.
3. A release from before `v3` reports these envelopes as `undecryptable`. They are intact:
   deploy forward again, do not re-enter them.
4. With no `v2:` envelope left in either table, a later change can drop the two older formats.

## Rotation

1. Generate a key: `openssl rand -hex 32`.
2. In the deployment's secrets, set `ENCRYPTION_KEY` to the new key and add the old one to
   `ENCRYPTION_KEY_PREVIOUS`. Redeploy.
3. Run `encryption-reseal` from `/admin/jobs` (or wait for the daily sweep). It reports how
   many envelopes it moved; a run that cannot open some envelope fails and says how many.
4. Once the new deployment serves every request, run it once more: a function instance still
   running the old configuration can seal a save under the old key during the rollout. When a
   run succeeds and reports `0` re-sealed, remove the old key from `ENCRYPTION_KEY_PREVIOUS`
   and redeploy.

A key that leaked is rotated the same way; the old key stops opening anything at step 4.
