---
title: "State management"
description: "Establishes v10r's rune-based state strategy — $state/$derived for component state, .svelte.ts modules or the Context API for shared state, with an SSR-safety…"
category: "Architecture & Request Pipeline"
---

# State management

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — structural pattern, no external services

Establishes v10r's rune-based state strategy — $state/$derived for component state, .svelte.ts modules or the Context API for shared state, with an SSR-safety rule against module-level state leaking across requests.

**When to use:** Reach for it when deciding whether shared reactive state should be a .svelte.ts module or Context-API-provided, especially anything touched during SSR.

**Capabilities:** reactive state · ssr-safe sharing

[Explore its composition, dependencies, evidence and adoption plan](/ontology/state-management)

**Needs:** v10r's implementation uses llm-provider

## Docs

- [docs/blueprint/state.md](/docs/blueprint/state) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/state.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/state.md))

## Code

- `src/lib/state/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/state) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/state))
- `pattern-library/bench/state-architectures/README.md` — How to hold a document people edit ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/bench/state-architectures/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/bench/state-architectures/README.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/state/layer-stack.svelte.test.ts` — supports claims only (passed, current; covers no invariant) · claims: layerStack is LIFO with idempotent push (re-push moves to top, pushing the top is a no-op), out-of-order and unknown-id pops that keep the top intact, and an empty stack where every id counts as top. ownsTop treats layers opened from within (through nested scopes, surviving an intermediate owner closing) as owned and a foreign layer as covering; wasTop falls back to isTop without an interaction snapshot. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/layer-stack.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/layer-stack.svelte.test.ts))
- unit-test `src/lib/state/branch-operation-monitor.svelte.test.ts` — supports claims only (passed, current; covers no invariant) · claims: BranchOperationMonitor polls while a run is running, stops and fires onDone exactly once on a terminal status, never polls a seeded terminal run, cancels the previous timer on re-start and halts on stop(). ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/branch-operation-monitor.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/branch-operation-monitor.svelte.test.ts))
- unit-test `src/lib/state/module-state.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Module-level $state and exported singletons in src/lib/**/*.svelte.ts are exactly the thirteen reviewed browser-only ones; a new one fails, and a factory or class field is not reported. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/module-state.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/module-state.gate.test.ts))

## Relationships

**Specialized by**

- [URL state](/docs/pattern-library/url-search-state)


---

_Machine-readable record: `state-management` in `pattern-library/registry.json`._
