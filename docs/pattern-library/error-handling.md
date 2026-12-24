---
title: "Error handling"
description: "Classifies errors into expected, unexpected, form, and API categories, each with its own mechanism: error() in a load, handleError for faults, fail() in an…"
category: "Architecture & Request Pipeline"
---

# Error handling

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Classifies errors into expected, unexpected, form, and API categories, each with its own mechanism: error() in a load, handleError for faults, fail() in an action, a returned apiError() in an endpoint.

**When to use:** Reach for it when deciding how to surface a failure from a load function, form action, or API endpoint.

**Capabilities:** error classification · error handling

[Explore its composition, dependencies, evidence and adoption plan](/ontology/error-handling)

## Docs

- [docs/blueprint/error-handling.md](/docs/blueprint/error-handling) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/error-handling.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/error-handling.md))

## Code

- `src/lib/server/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/errors))
- `src/lib/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/errors))
- `src/lib/server/http/error-report.ts` — reportServerError: errorId and one log line for faults only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-report.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-report.ts))
- `src/lib/server/http/response.ts` — The API error envelope ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/response.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/response.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/error-report.test.ts` — supports claims only (passed, current; covers no invariant) · claims: handleError gives faults an errorId and one log line and leaves errors thrown on purpose with their own body. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-report.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-report.test.ts))
- unit-test `src/lib/server/http/error-envelope.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every endpoint under /api returns the { error: { code, message } } envelope and never throws the framework error. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-envelope.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-envelope.gate.test.ts))

## Proof

- [`/showcases/shell/errors`](/showcases/shell/errors)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `error-handling` in `pattern-library/registry.json`._
