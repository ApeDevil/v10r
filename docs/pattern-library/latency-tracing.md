---
title: "Latency tracing"
description: "Every layer records spans into a request-scoped recorder stamped by the outermost handler; `Server-Timing` renders them for callers who already see internals…"
category: "Velocity Measurement"
---

# Latency tracing

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Velocity Measurement · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 3/5 invariants verified, 1 partial · **Risk:** medium — it sits on every request, and the header is client-readable

Every layer records spans into a request-scoped recorder stamped by the outermost handler; `Server-Timing` renders them for callers who already see internals, and `unattributed` reports the wall-clock time no span claimed.

**When to use:** Use anywhere performance matters and a slow response needs to decompose — the request lifecycle, domain operations, databases, caches, external services.

**Capabilities:** tracing · spans · server-timing · latency attribution · observability

[Explore its composition, dependencies, evidence and adoption plan](/ontology/latency-tracing)

**Needs:** v10r's implementation uses relational-db

## Avoid when

- The site is mostly prerendered and CDN-served, so few requests ever reach the handler to be traced
- Span detail cannot be limited to trusted callers — a public breakdown maps internals and hands out a timing oracle
- The tracer cannot sit outermost in the middleware chain, so total and unattributed would understate the request

## Alternatives

- **an OpenTelemetry exporter behind the same span API** — prefer when spans must leave the process for a vendor backend or join a trace across services
- **a single total duration (field TTFB or one log line)** — prefer when you only need to know that a response is slow, not which layer made it slow

## Docs

- [docs/blueprint/velocity/measurement.md#latency-tracing](/docs/blueprint/velocity/measurement) — Why unattributed is a floor, not a figure ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/measurement.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/measurement.md))

## Code

- `src/lib/server/http/request-timing.ts` — The span API domain code records into ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/request-timing.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/request-timing.ts))
- `src/hooks.server.ts` — requestTiming, outermost so `total` is the whole request ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))
- `src/lib/server/http/request-timing.hook.ts` — Decides who receives span detail and writes the header ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/request-timing.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/request-timing.hook.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/request-timing.test.ts` — verifies (passed, current) · covers span-cost-capped (partly), unattributed-is-floor, detail-only-insiders (partly), span-names-sanitized · claims: span() returns the work result and records a span, including when the work throws. readServerTimingMetric parses dur values tolerantly, rejects negative or malformed values, and reads back what toServerTimingHeader writes. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/request-timing.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/request-timing.test.ts))
- unit-test `src/lib/server/security/handle-chain.gate.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A source scan of hooks.server.ts asserts requestTiming is first in the sequence() chain and only requestTiming, requestDeadline and queryCensus sit above securityHeaders. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/handle-chain.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/handle-chain.gate.test.ts))
- unit-test `src/lib/server/http/request-timing.hook.test.ts` — verifies (passed, current) · covers detail-only-insiders · claims: A request answered before the caller is identified, and a response a shared cache may store, carry the total alone. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/request-timing.hook.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/request-timing.hook.test.ts))

## Proof

- [`/showcases/observability/overview`](/showcases/observability/overview)

## Invariants

- `span-cost-capped` [partially verified] Instrumentation does not materially damage performance — a span is one clock pair and one push, and the span list is capped so instrumenting inside a loop degrades to silence rather than to unbounded memory.
- `unattributed-is-floor` [verified] `unattributed` is a FLOOR, not a figure: concurrent spans overlap, so their durations can sum past the wall clock and the value clamps at zero. A zero means 'spans covered it', never 'nothing was missed'.
- `detail-only-insiders` [verified] Full span detail is disclosure — it maps internal architecture and hands out a timing oracle — so it goes only to callers who already see internals.
- `span-names-sanitized` [verified] Span names are sanitized to header tokens; a raw name would inject a delimiter and corrupt every field after it.
- `coverage-stated` [not verified] Coverage is stated, not implied: prerendered routes never reach the handler on a CDN-served deployment.

## Emulation notes

- Own the tracing API and put the vendor behind it. Domain code depends on the shape, so swapping `Server-Timing` for an OpenTelemetry exporter is one adapter, not a migration — and no dependency is needed to start.
- The tracer must be the OUTERMOST middleware or `total` measures a subset, and every 'unattributed' figure derived from it is understated. Where a security handler must be first for its own reasons, prove the ordering in a gate rather than arguing it in a comment.
- Never put the breakdown into an answer a shared cache stores. Round durations coarsely. Finer resolution is noise at request scale and a sharper clock is a sharper side channel.
- Treat an unset identity as nobody. v10r compared a paired-device id with `!== null`; requests answered before that id was read had `undefined` and received full detail.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [External service runtime](/docs/pattern-library/external-service-runtime) (optional)


---

_Machine-readable record: `latency-tracing` in `pattern-library/registry.json`._
