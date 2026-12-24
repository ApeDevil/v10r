---
title: "Source-of-truth gate"
description: "Every fact has exactly one owner; every other copy is typed, imported, generated with a --check, or bound by a drift test with a non-empty control — and…"
category: "Truth & Evidence"
---

# Source-of-truth gate

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 5 partial · **Risk:** low — the gates are tests; the cost is discipline about where facts live

Every fact has exactly one owner; every other copy is typed, imported, generated with a --check, or bound by a drift test with a non-empty control — and reading the owner fails closed instead of falling back to a second source.

**When to use:** Use whenever a fact must exist in more than one place — a client mirror of a server enum, a public page that states what a job enforces, a script that runs outside the bundler, two runtimes serving one registry.

**Capabilities:** single source of truth · drift test · generated artifact check · fail-closed configuration · mirror binding · stale allowance ratchet · copy drift detection

[Explore its composition, dependencies, evidence and adoption plan](/ontology/source-of-truth-gate)

**Needs:** v10r's implementation uses llm-provider, relational-db

## Avoid when

- The value is read in exactly one place — the owner and the reader are the same line, and a gate around it is ceremony
- Two sources genuinely need runtime arbitration — that is one owner too many; pick the owner instead of building an authority service

## Alternatives

- **Derive the copy instead of binding it (import or generate)** — prefer when the reader can reach the owner — a drift test is only for copies that cannot be derived
- **A runtime precedence chain (DB, then env, then default)** — prefer when never for authoritative configuration; acceptable only for presentation defaults where a wrong value is harmless

## Docs

- [docs/blueprint/integrity/truth.md#source-of-truth-gate](/docs/blueprint/integrity/truth) — The binding ladder (typed → imported → generated → drift test) and the fail-closed rule ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/truth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/truth.md))
- [docs/foundation/self-expressive-project.md](/docs/foundation/self-expressive-project) — The principle: one source of truth, gates over prose ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/self-expressive-project.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/self-expressive-project.md))

## Code

- `src/lib/server/docs/doc-filter.ts` — Imported owner: which docs are public, read by the routes and the ingester ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/docs/doc-filter.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/docs/doc-filter.ts))
- `src/lib/server/retention/schedule.ts` — Owner of every retention window; jobs and the privacy page read it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/schedule.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/schedule.ts))
- `src/lib/types/db-enums.ts` — Client mirror of the pgEnums, bound by a drift test ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/db-enums.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/db-enums.ts))
- `src/lib/server/ai/index.ts` — loadProviderRegistry: the DB is the only source; unreadable is an error, undecryptable is degraded, never an env fallback ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/index.ts))
- `scripts/patterns/build-derived.ts` — Generated copies with a byte-diff --check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/patterns/build-derived.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/patterns/build-derived.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/types/db-enums.drift.test.ts` — partially verifies (passed, current) · covers one-fact-one-owner (partly), four-copy-kinds (partly), non-empty-scan (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/db-enums.drift.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/db-enums.drift.test.ts))
- unit-test `src/lib/server/db/schema-filter.gate.test.ts` — partially verifies (passed, current) · covers one-fact-one-owner (partly), non-empty-scan (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema-filter.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema-filter.gate.test.ts))
- unit-test `src/lib/server/retention/schedule.gate.test.ts` — partially verifies (passed, current) · covers one-fact-one-owner (partly), non-empty-scan (partly), exemptions-shrink (partly) · claims: Every retention rule names an existing job, rule ids are unique, and windows are positive whole days. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/schedule.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/schedule.gate.test.ts))
- unit-test `src/lib/credits/registry.gate.test.ts` — partially verifies (passed, current) · covers non-empty-scan (partly), one-fact-one-owner (partly) · claims: Credit ids are unique, every entry belongs to a declared group, and every group has entries; hosted services claim no license and datasets name theirs. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/credits/registry.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/credits/registry.gate.test.ts))
- unit-test `src/lib/server/mcp/patterns/parity.test.ts` — partially verifies (passed, current) · covers one-fact-one-owner (partly) · claims: Malformed and unknown inputs are errors in both runtimes, with identical text. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/patterns/parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/patterns/parity.test.ts))
- unit-test `src/lib/server/ai/connections.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers owner-read-loud (partly) · claims: With no rows every provider is unconfigured with its suggested model; a stored key opens and derives capabilities; a disabled provider stays unconfigured even with a good key. The registry yields the Google embedding key once without serialising it, and reports the same unavailability reasons as resolveEmbeddingConnection. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/connections.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/connections.test.ts))
- unit-test `src/lib/server/ai/connections.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The public provider projection carries neither plaintext, ciphertext nor the model closure, and serialises updatedAt as ISO. The import closure of connections.ts and provider-connections.ts contains no $ or # alias imports and no import.meta. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/connections.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/connections.test.ts))
- unit-test `src/lib/server/ai/provider-registry.test.ts` — partially verifies (passed, current) · covers owner-read-loud (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/provider-registry.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/provider-registry.test.ts))

## Invariants

- `one-fact-one-owner` [partially verified] One fact, one owner. A second writable copy is a defect, not a configuration option.
- `four-copy-kinds` [partially verified] Every non-owner copy is typed, imported, generated with a check, or drift-tested — there is no fifth kind.
- `non-empty-scan` [partially verified] A drift test asserts its own scan was non-empty; an empty list must not pass vacuously.
- `exemptions-shrink` [partially verified] Exemption lists fail when an entry no longer applies, so allowances only shrink.
- `owner-read-loud` [partially verified] Reading the owner succeeds or fails loudly; it never silently substitutes another source.

## Emulation notes

- Climb the binding ladder from the cheap end: a `Record<Id, …>` type costs nothing at runtime and fails at compile time, so reach for a drift test only when the copy cannot be typed, imported or generated.
- Write the non-empty control first. The common failure of a drift test is not a false positive but a refactor that renames the thing it scans, after which it passes forever.
- Treat a fallback to a second configuration source as a bug report waiting to happen: it turns "the owner is unreadable" into "the system is quietly using last year's key".
- Generated copies are committed and diffed by the gate (`--check`), so a reviewer sees the derived change in the same diff as the source change.
- Drift starts with a copy nobody registered. Scan the tree once for the fact's shape (the number with its unit, the list's members) before binding, and again when the fact changes; a scan finds the spellings it knows, not a paraphrase.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Specialized by**

- [Resource anchor integrity](/docs/pattern-library/resource-anchor-integrity)
- [Asset rights manifest](/docs/pattern-library/asset-rights-manifest)

**Referenced by**

- [Comment-Free Codebase](/docs/pattern-library/comment-free-codebase)
- [Self-Expressive Refactoring](/docs/pattern-library/self-expressive-refactoring)
- [Domain Lexicon](/docs/pattern-library/domain-lexicon)


---

_Machine-readable record: `source-of-truth-gate` in `pattern-library/registry.json`._
