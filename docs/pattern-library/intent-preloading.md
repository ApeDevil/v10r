---
title: "Intent-based preloading"
description: "A policy layer over the app-wide `data-sveltekit-preload-data=\"hover\"` default, for the two cases the blanket setting gets wrong: routes too expensive to…"
category: "Interaction Velocity"
---

# Intent-based preloading

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Interaction Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** low — speculative only, never on a correctness path

A policy layer over the app-wide `data-sveltekit-preload-data="hover"` default, for the two cases the blanket setting gets wrong: routes too expensive to speculate on, and next screens predictable enough that waiting for a hover wastes the idle time.

**When to use:** Use when a link's cost or its probability differs from the average — an expensive report gets `code`, a strongly predicted next step gets `code-data` or a programmatic preload.

**Capabilities:** preloading · prefetch · speculative navigation · idle-time preloading

[Explore its composition, dependencies, evidence and adoption plan](/ontology/intent-preloading)

## Avoid when

- The route's data is expensive, highly volatile or unlikely to be used — a preload creates real backend work on a guess
- Bandwidth may be constrained, or a speculative load would pollute a cache
- No link's cost or follow-through probability differs from the average — the app-wide hover default already covers it

## Alternatives

- **SvelteKit's app-wide `data-sveltekit-preload-data="hover"` default alone** — prefer when every link has roughly average cost and probability, so no per-link policy is needed

## Docs

- [docs/blueprint/velocity/interaction.md#intent-based-preloading](/docs/blueprint/velocity/interaction) — The five intents and what each is for ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/interaction.md))

## Code

- `src/lib/nav/preload.ts` — PreloadIntent → SvelteKit attributes, preloadNow, preloadOnIdle ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload.ts))
- `src/app.html` — The app-wide hover default this layers over ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.html) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.html))
- `src/lib/nav/page-data-reuse.ts` — Answers returns to a file page from the HTTP cache ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/page-data-reuse.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/page-data-reuse.ts))
- `src/lib/nav/preload-policy.ts` — Keeps a hover from preloading data that only a function can render ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload-policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload-policy.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/nav/preload.test.ts` — verifies (passed, current) · covers failures-always-swallowed (partly), speculation-harmless (partly), no-viewport-data, idle-yields-cancellable (partly) · claims: preloadAttributes maps none to both attributes false and code to preload-code viewport with preload-data false. preloadNow calls nothing for none, preloadCode with the matched route id for code, preloadData only for code-data, and no preloadCode for an unmatched href. preloadOnIdle is a no-op without window (SSR) and falls back to a 1500ms timer when requestIdleCallback is missing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload.test.ts))
- unit-test `src/lib/nav/page-data-reuse.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A return to a page served as a file reads its data from the HTTP cache. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/page-data-reuse.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/page-data-reuse.test.ts))
- browser-test `tests/browser/intent-preload.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Back, Forward and the keyboard download a file page once; a rendered page is asked for on every return. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/intent-preload.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/intent-preload.spec.ts))

## Proof

- [`/showcases/velocity/interaction`](/showcases/velocity/interaction)

## Invariants

- `failures-always-swallowed` [partially verified] Preloading is never required for correctness — every call swallows its failures, so a warm cache cannot become load-bearing and let the cold path rot unnoticed.
- `speculation-harmless` [partially verified] Speculation is cancellable or harmless; nothing in the preload path mutates.
- `no-viewport-data` [verified] Data never fetches from mere visibility: `viewport` appears only in the code column, because on a page of forty links it would run forty route loads for someone who scrolled past.
- `idle-yields-cancellable` [partially verified] Idle work yields to real user work and is cancellable on unmount.

## Emulation notes

- The expensive level is `data` — it runs the route's real `load`. `code` is a CDN chunk and costs the server nothing, which is why an uncertain-but-heavy route gets code only.
- `requestIdleCallback` is still missing in Safari; the timeout fallback is late rather than never, which is the right failure for work nobody is waiting on.
- Preloading helps only where a pointer comes first. Back, Forward and Enter have no hover; reuse of downloaded data made Back 84 → 34 ms (lab, 50 ms latency).

## Relationships

**Referenced by**

- [Intent-Driven Execution](/docs/pattern-library/intent-driven-execution)
- [Idle and speculative work](/docs/pattern-library/idle-work)


---

_Machine-readable record: `intent-preloading` in `pattern-library/registry.json`._
