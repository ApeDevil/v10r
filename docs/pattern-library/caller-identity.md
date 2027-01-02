---
title: "Caller identity"
description: "One service proves to another who it is, with a pass that expires."
category: "Services"
---

# Caller identity

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Services · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 not-run) · 0/6 invariants verified, 3 partial · **Risk:** high — a wrong audience or a missing check lets in every application on the same platform; switched off, and never run against the real issuer

A service checks who is calling with a short-lived token that the hosting platform signs for the calling application, instead of a shared secret that works until someone replaces it. It accepts one issuer, audience, project and environment, and refuses everything else. In v10r it is built on both sides, switched off, and has never checked a token from the real platform.

**When to use:** Use when your application calls a service of your own, the platform it runs on can issue identity tokens, and a copied secret would open the service to anyone.

**Capabilities:** service identity · workload identity · expiring service token · caller verification · secretless service call

[Explore its composition, dependencies, evidence and adoption plan](/ontology/caller-identity)

**Needs:** required container-host (via external-service-runtime) · conditional key-value-store (when breaker state must be shared across instances; via resilience-policy)

## Avoid when

- The platform issues no identity tokens: a shared secret that is replaced without a gap is the honest choice
- The service has to know which person is asking: this token names the application only
- Both parts run in one process: nothing is called

## Alternatives

- **A shared secret that the service checks, with a previous one accepted during a change** — prefer when there is one caller and the issuer must not be able to stop the service
- **Client certificates on both sides (mTLS)** — prefer when you run the network between the services and can hand out certificates
- **A signature over each request** — prefer when a captured request must not work a second time

## Docs

- [docs/blueprint/architecture/external-service.md#caller-identity](/docs/blueprint/architecture/external-service) — What is checked and in which order, how long keys are held, what is missing for ML-DSA ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))
- [docs/blueprint/architecture/external-service.md#switching-over](/docs/blueprint/architecture/external-service) — The owner's steps to switch it on and retire the shared secret ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/external-service.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/external-service.md))

## Code

- `services/runtime-lab/src/caller_identity.rs` — The checks, one refusal per cause ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/caller_identity.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/caller_identity.rs))
- `services/runtime-lab/src/issuer_keys.rs` — The issuer's published keys: how long they are held, how often they are fetched ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/issuer_keys.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/issuer_keys.rs))
- `src/lib/server/showcases/external-service/vercel-identity.ts` — Exchanges the platform's token for one made out to this service ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/vercel-identity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/vercel-identity.ts))
- `src/lib/server/showcases/external-service/targets.ts` — Shared secret or identity, never both ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/targets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/targets.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/showcases/external-service/client.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers no-fallback-to-secret (partly), made-out-to-one-service (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/client.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/client.test.ts))
- unit-test `src/lib/server/showcases/external-service/targets.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-fallback-to-secret (partly), off-until-configured (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/targets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/targets.test.ts))
- unit-test `src/lib/server/showcases/external-service/contract-freshness.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every source file of the service is the one that passed its format check, lints and Rust tests. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/external-service/contract-freshness.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/external-service/contract-freshness.test.ts))
- workflow-run `services/runtime-lab/src/caller_identity.rs` — not executed · covers every-mismatch-refused (partly), declared-algorithms-only, keys-held-for-a-bound ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/caller_identity.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/caller_identity.rs))
- workflow-run `services/runtime-lab/src/config.rs` — not executed · covers off-until-configured (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/services/runtime-lab/src/config.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/services/runtime-lab/src/config.rs))

## Invariants

- `every-mismatch-refused` [not verified] A token is accepted only when its signature, issuer, audience, expiry, project and environment are all right.
- `declared-algorithms-only` [not verified] Only a declared signing algorithm is accepted, whatever keys the issuer publishes.
- `keys-held-for-a-bound` [not verified] The issuer's keys are held for a stated time and never used past it. An issuer that cannot be reached leads to a refusal.
- `no-fallback-to-secret` [partially verified] With the identity switched on, the caller never sends the shared secret. Without a token it sends nothing.
- `made-out-to-one-service` [partially verified] The token is made out to this one service and sent only where a credential is asked for.
- `off-until-configured` [partially verified] Without its settings both sides behave as before, and half a configuration is refused.

## Emulation notes

- Ask for a token made out to your service. A platform's default audience often covers a whole team, and then any of its services could use the token against yours.
- Compare the project's id, not its name: a name can be freed and taken by someone else.
- Nobody has used this in production. The first switch-over is also the first check with a real token, so keep the shared secret until it has worked.
- A captured token works until it expires. Where that matters, sign each request.
- For one person: there is no secret left to replace, and one more outside party that can stop the service.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [External service runtime](/docs/pattern-library/external-service-runtime) — The separately deployed service and its one client, which this changes the credential of.

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Identify, answered for a service: the application proves itself with a token that expires.
- [Replaceable cryptography](/docs/pattern-library/replaceable-cryptography) — The accepted signing algorithms are declared, and what their successor waits for is on its list.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `caller-identity` in `pattern-library/registry.json`._
