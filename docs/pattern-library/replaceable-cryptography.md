---
title: "Replaceable cryptography"
description: "Knows where every encryption method is used, and how to get rid of one."
category: "Crossings"
---

# Replaceable cryptography

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Crossings · **Tier:** deep · **Maturity (derived):** demonstrated · 2/6 invariants verified, 4 partial · **Risk:** medium — a complete list says nothing about correct use, and entries about libraries and providers were read, not measured

Every algorithm in use stands on one typed list with its purpose, its places in the code, who chose it, its status and the way out. A gate fails when code names an algorithm that is not listed. Three rules keep the way out open: never implement an algorithm, let every value name its algorithm or key, and never fall back in silence.

**When to use:** Use when a project signs, encrypts or hashes in more than one place, or keeps encrypted values for years.

**Capabilities:** algorithm inventory · cryptographic agility · unlisted algorithm gate · way out of an algorithm · post-quantum migration plan

[Explore its composition, dependencies, evidence and adoption plan](/ontology/replaceable-cryptography)

## Avoid when

- One library does all of it and keeps nothing: its version number already says what is in use
- An auditor needs a cryptographic bill of materials in a standard format: generate that with a tool

## Alternatives

- **One crypto module that everything must go through** — prefer when the code is new and small; a list still has to cover what libraries and providers choose
- **A managed key service** — prefer when keys must be replaced without touching the application and its cost is acceptable

## Docs

- [docs/blueprint/communication/replaceable-cryptography.md](/docs/blueprint/communication/replaceable-cryptography) — The three rules, the choice per purpose with its date, what waits for others, what the gate cannot show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/replaceable-cryptography.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/replaceable-cryptography.md))

## Code

- `src/lib/server/cryptography/algorithm-inventory.ts` — The list: purpose, places, who chose it, status, way out ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cryptography/algorithm-inventory.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cryptography/algorithm-inventory.ts))
- `src/lib/server/cryptography/algorithm-mentions.ts` — How an algorithm is recognised in code ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cryptography/algorithm-mentions.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cryptography/algorithm-mentions.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/cryptography/algorithm-inventory.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers every-algorithm-listed (partly), no-dead-place, way-out-stated (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cryptography/algorithm-inventory.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cryptography/algorithm-inventory.gate.test.ts))
- unit-test `src/lib/server/cryptography/algorithm-inventory.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers gate-seen-to-fail ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cryptography/algorithm-inventory.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cryptography/algorithm-inventory.gate.test.ts))
- unit-test `src/lib/server/security/aes-gcm.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers value-names-its-key (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/aes-gcm.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/aes-gcm.test.ts))
- db-test `src/lib/server/auth/mcp-authorization.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-silent-fallback (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/mcp-authorization.pglite.test.ts))

## Invariants

- `every-algorithm-listed` [partially verified] Code that runs or ships names no algorithm that is missing from the list, with the file that names it.
- `no-dead-place` [verified] A listed file that is gone, or no longer uses an algorithm the project chose itself, fails the build.
- `way-out-stated` [partially verified] Each use says who chose the algorithm, what happens to existing values when it goes, and who has to move first.
- `value-names-its-key` [partially verified] A value that must be opened later names the algorithm or format and the key that made it.
- `no-silent-fallback` [partially verified] A weaker or unknown algorithm is on the list of accepted ones or is refused.
- `gate-seen-to-fail` [verified] Each kind of violation the gate looks for is planted and seen to fail.

## Emulation notes

- Let a scan print what your code names first, then write the entries. Most of them belong to a library or a provider.
- Say who has to move first. `null` means you can act today, and those entries are your work list.
- v10r breaks one of its own rules and says so: Better Auth keeps sign-in secrets without naming the key.
- For one person: the list and its gate are enough. Plan key exchange first, since traffic recorded today can be read later.

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Replace is one of its seven questions; the list answers it for algorithms.
- [Encryption key ring](/docs/pattern-library/encryption-key-ring) — The worked example: envelopes name their format and key, so both can change.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Transport proof](/docs/pattern-library/transport-proof)
- [Caller identity](/docs/pattern-library/caller-identity)
- [Device link](/docs/pattern-library/device-link)
- [Signed update](/docs/pattern-library/signed-update)


---

_Machine-readable record: `replaceable-cryptography` in `pattern-library/registry.json`._
