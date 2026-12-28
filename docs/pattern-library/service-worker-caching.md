---
title: "Service-worker caching contract"
description: "Shows a helpful page when the connection is gone."
category: "PWA"
---

# Service-worker caching contract

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — touches deploy config and can affect every installed client if misconfigured

The custom service worker precaches only the icons and the offline page's own assets (parsed from its HTML), fills the rest of the hashed build cache-first as it is used, serves HTML and __data.json network-only, never intercepts /api/* or SSE, and ships a kill switch that force-wipes caches and unregisters on a bad deploy.

**When to use:** Use when you need an installable offline shell without caching personalized HTML, plus a documented recovery path for a broken worker.

**Capabilities:** service worker · offline fallback

[Explore its composition, dependencies, evidence and adoption plan](/ontology/service-worker-caching)

**Needs:** required service-worker

## Avoid when

- Unvisited routes must work fully offline — precaching only the offline shell leaves them to the offline page

## Alternatives

- **Workbox** — prefer when several routes need different caching strategies and its routing layer replaces code you would write by hand

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))

## Code

- `src/service-worker/index.ts` — built on $app/manifest, $app/service-worker and $app/env (SvelteKit 3); its own tsconfig carries the WebWorker types ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/service-worker/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/service-worker/index.ts))
- `src/lib/pwa/sw-policy.ts` — offlineShellAssets: what install precaches ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/sw-policy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/sw-policy.ts))
- `src/lib/pwa/offline-desk-copy.ts` — The copy of one page's application files, made on request and renewed by each new worker ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/offline-desk-copy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/offline-desk-copy.ts))
- `src/routes/offline/` — The offline page: links inside the app need their own answer offline ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/offline) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/offline))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/pwa/sw-policy.test.ts` — supports claims only (passed, current; covers no invariant) · claims: shouldHandle handles same-origin GET pages and refuses non-GET methods, every /api/ path and any text/event-stream request. isImmutableAsset accepts hashed /_app/immutable/ assets only without a query string, and mayCache accepts only basic 2xx responses without no-store/private or Set-Cookie. offlineShellAssets returns only the build assets the offline HTML references, de-duplicated, and manifestPathname maps base-relative manifest paths to request pathnames, keeping a base path. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/sw-policy.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/sw-policy.test.ts))
- unit-test `src/lib/pwa/service-worker.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Run against fake caches, the shipped worker stores no page or data response, answers an offline navigation with the prerendered offline page, and refuses a hashed asset marked private. Install fetches only the offline shell; activation and sign-out drop earlier builds and leave other features' caches. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/service-worker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/service-worker.test.ts))
- unit-test `src/lib/pwa/service-worker.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Run against fake caches, the copy is made only on request, is complete or absent, never mixes two releases, and a next release that cannot renew it still installs and leaves the earlier copy working. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/service-worker.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/service-worker.test.ts))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

## Relationships

**Built on by**

- [Update flow](/docs/pattern-library/pwa-update-flow)
- [Web push channel](/docs/pattern-library/web-push)


---

_Machine-readable record: `service-worker-caching` in `pattern-library/registry.json`._
