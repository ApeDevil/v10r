---
title: "Transport proof"
description: "Finds out which encryption a server really supports, and writes down the day."
category: "Crossings"
---

# Transport proof

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Crossings · **Tier:** deep · **Maturity (derived):** demonstrated · 1/4 invariants verified, 3 partial · **Risk:** low — a result covers the machine, the host and the day; the deployed application can still negotiate something else

A provider's statement that its service uses post-quantum key exchange becomes a dated measurement. A script run by hand offers a host nothing but the hybrid key exchange, then makes an ordinary connection, and records hybrid, classical only or not reachable.

**When to use:** Use before you call a connection post-quantum, and again when a provider, a runtime or a region changes.

**Capabilities:** key exchange measurement · post-quantum support check · dated transport measurement · postgres tls check

[Explore its composition, dependencies, evidence and adoption plan](/ontology/transport-proof)

## Avoid when

- The provider runs both ends of the connection: its statement is all you can get
- You need to know what one real connection agreed on: read it at the endpoint that made it, this check shows only what the host supports

## Alternatives

- **A public TLS test site or `openssl s_client` by hand** — prefer when one public website is checked once and nobody needs the result again
- **The provider's statement, with its source and the day it was read** — prefer when the connection carries nothing that would still matter in ten years

## Docs

- [docs/blueprint/communication/transport-proof.md](/docs/blueprint/communication/transport-proof) — What is asked, how the owner runs it, what a result does not show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/transport-proof.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/transport-proof.md))

## Code

- `scripts/crossings/transport-proof.ts` — The two connections and how their outcome is read ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/transport-proof.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/transport-proof.ts))
- `scripts/crossings/measured-services.ts` — Addresses from the environment, without credentials ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/measured-services.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/measured-services.ts))
- `scripts/crossings/proof-record.ts` — What is stored, and which older results stay ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/proof-record.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/proof-record.ts))
- `scripts/crossings/run.ts` — The command; stops when a proxy is set ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/run.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/run.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `scripts/crossings/transport-proof.test.ts` (1 selected test group) — verifies (passed, current) · covers classical-needs-refusal, hybrid-offered-alone (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/transport-proof.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/transport-proof.test.ts))
- unit-test `scripts/crossings/transport-proof.test.ts` (1 selected test group) — partially verifies (passed, current) · covers nothing-secret-sent (partly) · claims: A database that starts TLS its own way is measured like any other host. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/transport-proof.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/transport-proof.test.ts))
- unit-test `scripts/crossings/measured-services.test.ts` — partially verifies (passed, current) · covers nothing-secret-sent (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/measured-services.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/measured-services.test.ts))
- unit-test `scripts/crossings/proof-record.test.ts` — partially verifies (passed, current) · covers results-dated (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/crossings/proof-record.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/crossings/proof-record.test.ts))

## Invariants

- `hybrid-offered-alone` [partially verified] Hybrid is reported only when a connection that offers nothing but the hybrid key exchange over TLS 1.3 succeeds.
- `classical-needs-refusal` [verified] Classical only needs a clear refusal by the host and an ordinary connection that succeeds. Silence, a cut connection or an untrusted certificate is reported as not reachable.
- `nothing-secret-sent` [partially verified] No user name, password or query is sent, and no address is stored.
- `results-dated` [partially verified] Each measurement carries its date and runtime, and a new run replaces only the services it measured.

## Emulation notes

- Offer only the hybrid instead of connecting normally and looking: Node cannot name the hybrid afterwards.
- Run it where no proxy stands in between. The command stops when the environment names one; that stop has no test.
- v10r has no measurement yet. Until its owner runs the command, every crossing stays stated by the provider or unknown.
- For one person: run it when a provider announces a change, commit the result file, and do not put it in a schedule.

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Where a result goes: the key exchange of a crossing becomes measured, with its date.
- [Replaceable cryptography](/docs/pattern-library/replaceable-cryptography) — Its list says which key exchange is meant to be in use; a proof shows what a host accepts.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.


---

_Machine-readable record: `transport-proof` in `pattern-library/registry.json`._
