---
title: "Update flow"
description: "A pending service-worker update rides the next client-side navigation silently, or for navigation-less sessions surfaces one persistent reload toast after 30…"
category: "PWA"
---

# Update flow

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — activating an update reloads every open tab, so unsaved input in another tab is lost unless it is stored

A pending service-worker update rides the next client-side navigation silently, or for navigation-less sessions surfaces one persistent reload toast after 30 minutes, and never auto-activates with skipWaiting().

**When to use:** Use when releasing a new service-worker version without disrupting an in-progress user session.

**Capabilities:** update prompt · service worker update

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pwa-update-flow)

**Needs:** required service-worker

## Avoid when

- Pages hold input that does not survive a reload — when one tab activates the new worker, every open tab reloads

## Alternatives

- **skipWaiting() on install** — prefer when the worker caches nothing a page still running the old build could need

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))

## Code

- `src/lib/components/shell/UpdatePrompt.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/UpdatePrompt.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/UpdatePrompt.svelte))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/pwa/service-worker.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A new worker waits after install and takes over only when the page asks. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/service-worker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/service-worker.test.ts))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Service-worker caching contract](/docs/pattern-library/service-worker-caching) — The update flow governs a service worker that is already installed.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `pwa-update-flow` in `pattern-library/registry.json`._
