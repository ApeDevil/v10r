---
title: "Rate limiting"
description: "Limits how often one visitor can do something, so nobody overloads the site."
category: "Anti-Abuse"
---

# Rate limiting

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** deep · **Maturity (derived):** proven (health: 1 unverified-showcase) · 5/5 invariants verified · **Risk:** medium — throttling correctness affects both abuse defense and legitimate-user access

A sliding-window rate limiter factory that produces per-purpose limiters (email, IP, comments, grants). A shared key-value store (Upstash Redis) enforces each cap globally, across every instance; when the store is unavailable an in-process limiter with the same caps takes over, which bounds each key per instance only, so losing the store costs precision, never availability. A store that is merely slow is a separate policy: the request passes by default, or is refused where the limiter opts in.

**When to use:** Use whenever an endpoint or action needs abuse-resistant request throttling that keeps bounding callers when the shared store is out of quota or down.

**Capabilities:** sliding window · local fallback · per-key limiter

[Explore its composition, dependencies, evidence and adoption plan](/ontology/rate-limiting)

**Needs:** conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window)

## Avoid when

- Only a few known callers reach the endpoint: a cap on body size and a deadline are enough
- Login attempts under the default slow-store policy: a slow store lets the request pass. Opt into refusal or decide by the in-process count, and key on account plus address, account, and address separately, so an office behind one address is not locked out

## Alternatives

- **Limits at the edge or in the firewall** — prefer when the traffic should never reach your code

## Docs

- [docs/blueprint/abuse/rate-limits.md](/docs/blueprint/abuse/rate-limits) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/rate-limits.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/rate-limits.md))

## Code

- `src/lib/server/abuse/rate-limit/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/abuse/rate-limit) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/abuse/rate-limit))
- `src/lib/server/http/rate-limit.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.ts))
- `src/lib/server/abuse/ip-bucket.ts` — One key per IPv6 network, not per address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/ip-bucket.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/ip-bucket.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/rate-limit.test.ts` (4 selected test groups) — verifies (passed, current) · covers store-loss-still-counts, slow-is-its-own-policy, memory-is-bounded · claims: When Redis is unconfigured or throws, a production limiter counts in process memory: it admits up to the cap, then refuses. The local window slides, and it forgets the oldest key past its key ceiling. A Redis answer slower than the deadline follows the limiter's onTimeout policy, separate from onError. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.test.ts))
- unit-test `src/lib/server/abuse/ip-bucket.test.ts` (2 selected test groups) — verifies (passed, current) · covers key-is-a-network · claims: IPv6 callers share one bucket per /64, IPv4-mapped addresses key as IPv4, and an unknown address still gets a bucket. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/ip-bucket.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/ip-bucket.test.ts))
- unit-test `src/lib/server/abuse/rate-limit/per-email.test.ts` (2 selected test groups) — verifies (passed, current) · covers peek-costs-nothing · claims: The email limit is checked without using a slot and charged only on a send, under the same key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/rate-limit/per-email.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/rate-limit/per-email.test.ts))

## Proof

- [`/showcases/abuse/rate-limits`](/showcases/abuse/rate-limits)

## Invariants

- `store-loss-still-counts` [verified] When the shared store is missing or fails, production counts in its own memory with the same cap instead of refusing or admitting everyone.
- `slow-is-its-own-policy` [verified] An answer that comes too late follows its own rule, admit or refuse, chosen for each limiter.
- `memory-is-bounded` [verified] The counts in memory have a largest number of keys; the oldest is forgotten first.
- `key-is-a-network` [verified] A caller’s key covers the IPv6 network a visitor owns, and an unknown address still has a key.
- `peek-costs-nothing` [verified] Asking whether an email may be sent uses no slot; sending one does, under the same key.

## Emulation notes

- Give each purpose its own limiter and prefix. One shared bucket lets a busy search lock the sign-in.
- Answer 429 with Retry-After and the same body shape as every other error.
- Take the caller’s address from the platform’s trusted header, not from the first entry of X-Forwarded-For, which a caller can write.
- Refuse on a slow store only where few guesses matter (a six-digit code). Everywhere else a slow store would shut out all visitors.
- One instance needs no shared store: the limiter in memory is the whole pattern.

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Hosted MCP](/docs/pattern-library/hosted-mcp)
- [MCP authorization](/docs/pattern-library/mcp-authorization)
- [Step-up verification](/docs/pattern-library/step-up-verification)
- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline)
- [Comments](/docs/pattern-library/comments)
- [Tribe](/docs/pattern-library/tribe)
- [Name check](/docs/pattern-library/name-check)

**Referenced by**

- [Voice input](/docs/pattern-library/voice-input)
- [Bot decision & abuse audit](/docs/pattern-library/bot-decision-audit)
- [Pageview collector hook](/docs/pattern-library/pageview-collector)
- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `rate-limiting` in `pattern-library/registry.json`._
