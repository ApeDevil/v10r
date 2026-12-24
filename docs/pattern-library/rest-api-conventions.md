---
title: "REST API conventions"
description: "Defines the file-based +server.ts convention for REST endpoints: Valibot validation, one returned error envelope (never error()), bounded pagination and bodies."
category: "Architecture & Request Pipeline"
---

# REST API conventions

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — structural pattern, no external services

Defines the file-based +server.ts convention for REST endpoints: Valibot validation, one returned error envelope (never error()), bounded pagination and bodies.

**When to use:** Reach for it when building a new REST or SSE endpoint under src/routes/api/.

**Capabilities:** rest endpoints · pagination · response envelopes

[Explore its composition, dependencies, evidence and adoption plan](/ontology/rest-api-conventions)

**Needs:** v10r's implementation uses key-value-store

## Alternatives

- **RFC 9457 problem details (application/problem+json)** — prefer when third parties consume the API with generic tooling and no error format exists yet

## Docs

- [docs/blueprint/api.md](/docs/blueprint/api) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/api.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/api.md))
- [docs/stack/capabilities/api.md](/docs/stack/api) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/api.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/api.md))

## Code

- `src/routes/api/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api))
- `src/lib/server/http/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/http) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/http))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/api.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: No client-reachable source calls a mutating, non-exempt /api/ route with a string-literal bare fetch lacking X-Requested-With or the CSRF_HEADER constant; the matcher's controls show it fires, ignores apiFetch and GETs, and accepts inline and constant headers. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/api.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/api.gate.test.ts))
- unit-test `src/lib/server/http/body.test.ts` — supports claims only (passed, current; covers no invariant) · claims: readJsonBounded refuses a declared oversize without pulling the stream (and cancels it), refuses an undeclared oversize by counting bytes, accepts exactly the budget and refuses one byte more, counts bytes not characters, decodes split multi-byte sequences, and distinguishes invalid or empty JSON from oversize. readTextBounded returns text within budget, refuses oversize and returns '' for an empty body; payloadTooLargeResponse is a 413 with error.code payload_too_large and no jsonrpc key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/body.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/body.test.ts))
- unit-test `src/lib/server/http/rate-limit.test.ts` — supports claims only (passed, current; covers no invariant) · claims: createLimiter passes through in dev without Redis, counts in process memory (same max per window, bounded key count) in prod without Redis and when Redis throws, defaults onError to local, and passes through only when onError is open; onError and onTimeout are independent. peek reports quota without consuming it, reading the local count on a Redis error and failing open when Redis hangs past the bounded timeout; isDocumentRequest trusts Sec-Fetch-Dest over Accept and defaults to non-document. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/rate-limit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/rate-limit.test.ts))
- unit-test `src/lib/server/http/error-envelope.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: apiError and apiValidationError answer { error: { code, message, fields? } }; no endpoint under src/routes/api imports the framework's error(), and a bare-string error body appears only in the two MCP endpoints whose protocol defines it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/error-envelope.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/error-envelope.gate.test.ts))
- unit-test `src/lib/server/http/pagination.test.ts` — supports claims only (passed, current; covers no invariant) · claims: page, pageSize and limit are whole numbers within their bounds for missing, negative, fractional, infinite and text input; a forged cursor reads as no cursor, and a cursor is offered only while another page exists. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/pagination.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/pagination.test.ts))
- unit-test `src/lib/server/http/page-parameter.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: No server route reads the page parameter by hand; at least six read it through readPage or parsePagination. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/page-parameter.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/page-parameter.gate.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `rest-api-conventions` in `pattern-library/registry.json`._
