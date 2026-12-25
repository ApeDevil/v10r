---
title: "Provider registry & routing"
description: "Picks a chat, tool-calling or vision provider per turn, pauses a rate-limited one through a breaker shared over Redis, and moves to the next provider only…"
category: "AI"
---

# Provider registry & routing

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** medium — external LLM providers with quota limits

Picks a chat, tool-calling or vision provider per turn, pauses a rate-limited one through a breaker shared over Redis, and moves to the next provider only while nothing of the answer has reached the reader. After that a failure closes the message with a note, so no text is repeated.

**When to use:** Use when an app has several LLM providers, for example on free quotas, and must fall over from one to the next without repeating text.

**Capabilities:** provider routing · circuit breaker

[Explore its composition, dependencies, evidence and adoption plan](/ontology/provider-routing)

**Needs:** required llm-provider · conditional key-value-store (when breaker state must be shared across instances; or when more than one instance serves: only the shared store lets one instance see a pause another one set)

## Avoid when

- There is one provider: a retry with back-off and a clear error is enough
- The SDK's own retries stay on — set them to 0, or each pause is preceded by several calls to the limited provider
- A daily quota is the usual limit — the pause is one minute and Retry-After is not read, so a spent provider is asked again all day; store the reset time instead

## Alternatives

- **A hosted LLM gateway with fallback chains** — prefer when one more hop, vendor and place for the keys is acceptable, and fallback need not depend on what the client has already seen

## Docs

- [docs/blueprint/ai/provider-routing.md](/docs/blueprint/ai/provider-routing) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/provider-routing.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/provider-routing.md))

## Code

- `src/lib/server/ai/providers.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/providers.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/providers.ts))
- `src/lib/server/ai/_shared/streaming-turn.ts` — Rotation: another provider only while no content reached the client ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/_shared/streaming-turn.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/_shared/streaming-turn.ts))
- `src/lib/server/ai/errors.ts` — Status-based classification; provider prose never reaches a log or client ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/errors.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/errors.ts))
- `src/lib/server/resilience/breaker.ts` — The shared pause; a sign-in or unknown error does not move on ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/breaker.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/breaker.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/providers.test.ts` (5 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: User provider preferences are stored per user and can be cleared. resolveActiveProvider honours a configured preference, then the project default, then registry order, skipping entries whose key did not decrypt, and returns null when nothing is configured. getFallbackProviders excludes the active provider and unconfigured entries. resolveToolProvider and resolveVisionProvider return only tool-capable or vision-capable recognized models, ignoring a preference or default that lacks the capability, and return null when none qualifies. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/providers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/providers.test.ts))
- unit-test `src/lib/server/ai/providers.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: With Redis mocked away, markCooldown makes isCooledDown true and getCooldownResumeAt return a future ISO timestamp, and an uncooled provider returns null. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/providers.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/providers.test.ts))
- unit-test `src/lib/server/ai/_shared/streaming-turn.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A failure before any content rotates to the next provider; after content the turn closes with an error note and never repeats text; a user stop never rotates. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/_shared/streaming-turn.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/_shared/streaming-turn.test.ts))
- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A 429 cools a provider once per failed attempt on both surfaces. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/server/ai/errors.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Message, URL, body, headers and cause of a provider error appear in neither the classified error, the client frame nor the log line. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/errors.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/errors.test.ts))
- unit-test `src/lib/server/resilience/breaker.shared.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A cooldown opens for every instance and ends at one shared expiry. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/breaker.shared.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/breaker.shared.test.ts))

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Resilience policy](/docs/pattern-library/resilience-policy) — Rate-limited providers trip a circuit breaker so the resolver routes around them; any breaker satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `provider-routing` in `pattern-library/registry.json`._
