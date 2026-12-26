---
title: "Error handling"
description: "Classifies errors into expected, unexpected, form, and API categories, each with its own mechanism: error() in a load, handleError for faults, fail() in an…"
category: "Architecture & Request Pipeline"
---

# Error handling

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** proven (health: 1 unverified-showcase) · 4/4 invariants verified · **Risk:** low — structural pattern, no external services

Classifies errors into expected, unexpected, form, and API categories, each with its own mechanism: error() in a load, handleError for faults, fail() in an action, a returned apiError() in an endpoint.

**When to use:** Reach for it when deciding how to surface a failure from a load function, form action, or API endpoint.

**Capabilities:** error classification · error handling

[Explore its composition, dependencies, evidence and adoption plan](/ontology/error-handling)

## Avoid when

- A script or a job without a visitor: let it fail loudly and keep the message

## Alternatives

- **Problem details (RFC 9457)** — prefer when outside clients already read application/problem+json

## Docs

- [docs/blueprint/error-handling.md](/docs/blueprint/error-handling) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/error-handling.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/error-handling.md))

## Code

- `src/lib/server/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/errors))
- `src/lib/errors/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/errors) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/errors))
- `src/lib/server/http/error-report.ts` — reportServerError: errorId and one log line for faults only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-report.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-report.ts))
- `src/lib/server/http/response.ts` — The API error envelope ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/response.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/response.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/error-report.test.ts` — verifies (passed, current) · covers faults-logged-once, log-has-no-message · claims: handleError gives faults an errorId and one log line and leaves errors thrown on purpose with their own body. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-report.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-report.test.ts))
- unit-test `src/lib/server/http/error-envelope.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers one-api-shape, endpoints-return-errors · claims: Every endpoint under /api returns the { error: { code, message } } envelope and never throws the framework error. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-envelope.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-envelope.gate.test.ts))

## Proof

- [`/showcases/shell/errors`](/showcases/shell/errors)

## Invariants

- `faults-logged-once` [verified] An unexpected error gets an id and one log line; an error thrown on purpose gets neither.
- `log-has-no-message` [verified] The log line holds the error’s type and stack frames, never its text, which may repeat a secret or a query.
- `one-api-shape` [verified] Every endpoint answers an error as { error: { code, message } }, except where a protocol defines the body.
- `endpoints-return-errors` [verified] An endpoint returns its error; it never throws the framework’s, whose body has another shape.

## Emulation notes

- Show the id on the error page. It joins what a visitor reports to the one log line.
- Answer 404, not 403, for a record that belongs to someone else: 403 confirms that it exists.
- Decide by who can act: the visitor can fix it (form errors), the visitor should know (a page with a status), only you can fix it (id and log).
- Give codes stable names and treat messages as text that may change; clients branch on the code.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `error-handling` in `pattern-library/registry.json`._
