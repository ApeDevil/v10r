---
title: "Update flow"
description: "Updates an installed web app without interrupting anyone."
category: "PWA"
---

# Update flow

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — an editor that keeps input outside form fields must cancel beforeunload until its save is confirmed. The kill switch and the framework's reload for a missing old file skip the check

A pending service-worker update rides the next client-side navigation silently, or for navigation-less sessions surfaces one persistent reload toast after 30 minutes. It never auto-activates with skipWaiting(), and a tab with unsaved or unknown input is not reloaded unless its user agrees.

**When to use:** Use when releasing a new service-worker version without disrupting an in-progress user session.

**Capabilities:** update prompt · service worker update

[Explore its composition, dependencies, evidence and adoption plan](/ontology/pwa-update-flow)

**Needs:** required service-worker

## Avoid when

- Editors cannot say whether their input is saved: without a beforeunload guard, text in a field counts as unknown, so the update asks even after a save

## Alternatives

- **skipWaiting() on install** — prefer when the worker caches nothing a page still running the old build could need

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))

## Code

- `src/lib/components/shell/UpdatePrompt.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/UpdatePrompt.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/UpdatePrompt.svelte))
- `src/lib/components/shell/app-update.ts` — When a tab reloads, asks or waits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/app-update.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/app-update.ts))
- `src/lib/components/shell/reload-readiness.ts` — Ready, unsaved or unknown. Its beforeunload listener has to be added first: Chromium did not run a capturing one ahead of earlier ones ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/reload-readiness.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/reload-readiness.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/pwa/service-worker.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A new worker waits after install and takes over only when the page asks. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/service-worker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/service-worker.test.ts))
- unit-test `src/lib/components/shell/app-update.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A new worker reloads a clean tab and leaves one with unsaved or unknown input alone; agreeing to lose the input reloads after one question. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/app-update.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/app-update.test.ts))
- browser-test `tests/browser/app-update.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: In Chromium with the real worker, a second tab with typed text keeps it when the first tab updates, and a clean page updates with the next link. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/app-update.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/app-update.spec.ts))
- browser-test `tests/browser/recovery-scenario.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: An update requested during a save conflict waits for the user and keeps the draft. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/recovery-scenario.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/recovery-scenario.spec.ts))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Service-worker caching contract](/docs/pattern-library/service-worker-caching) — The update flow governs a service worker that is already installed.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `pwa-update-flow` in `pattern-library/registry.json`._
