---
title: "Testing infrastructure"
description: "Fast tests for logic, and tests that run against a real database engine."
category: "Architecture & Request Pipeline"
---

# Testing infrastructure

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — structural pattern, no external services

Two vitest lanes over one config: a fast `unit` lane and a `db` lane whose files restore a PGlite datadir snapshot built once per run, plus the source-scanning gate tests that ratchet architectural and naming invariants.

**When to use:** Reach for it when writing tests that need database isolation, when deciding whether a guarantee earns a test at all, or when adding a gate that scans the source tree.

**Capabilities:** test isolation · in-process database · source-scanning gates

[Explore its composition, dependencies, evidence and adoption plan](/ontology/testing-infrastructure)

**Needs:** v10r's implementation uses relational-db

## Docs

- [docs/blueprint/testing/strategy.md](/docs/blueprint/testing/strategy) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/strategy.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/strategy.md))
- [docs/blueprint/testing/ai-testing-infrastructure.md](/docs/blueprint/testing/ai-testing-infrastructure) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/ai-testing-infrastructure.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/ai-testing-infrastructure.md))

## Code

- `src/lib/server/test/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/test) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/test))
- `vitest.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vitest.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vitest.config.ts))
- `src/lib/server/test/README.md` — Which lane proves what, how to read a skipped lane, and how to pair a check with faults ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/README.md))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/architecture.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Server domain modules import no SvelteKit (any entry point) or $app surface, environment reads stay in a recorded set, cross-domain imports resolve to the target barrel, db imports no sibling domain, errors/ stays beneath the sink, and the domain graph has no growing mutually-recursive cluster; the import scan must find over 1000 edges. Components import downward only, the default barrel re-exports only the cheap layers, and nothing imports a component module for its side effects alone. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/architecture.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/architecture.gate.test.ts))
- unit-test `src/lib/naming.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The source tree reintroduces no retired term, /api/me, rag-named declaration or retired package-script subsystem, and every allowance names existing files with a reason and is still needed. Each exported type, function and constant is declared in exactly one file, client projections use Public<Name> not <Name>DTO, no file is named for a bucket, acronyms are spelled as words in mixed-case names, and every i18n key has a namespace. Every suite that boots a test database is named *.pglite.test.ts, and the scan finds such suites. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/naming.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/naming.gate.test.ts))
- db-test `src/lib/server/test/planted-faults.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: For four guarantees every faulty variant is noticed and no correct one raises an alarm. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/planted-faults.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/planted-faults.pglite.test.ts))
- unit-test `src/lib/server/test/lane-reporter.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A requested optional lane fails when its tests were absent or skipped, and an ordinary run names the lane as not run. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/lane-reporter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/lane-reporter.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Software Assurance](/docs/pattern-library/software-assurance)
- [Risk-Proportionate Assurance](/docs/pattern-library/risk-proportionate-assurance)
- [Formal verification](/docs/pattern-library/formal-verification)
- [Testing with simulated users](/docs/pattern-library/testing-with-simulated-users)
- [Local world](/docs/pattern-library/local-world)


---

_Machine-readable record: `testing-infrastructure` in `pattern-library/registry.json`._
