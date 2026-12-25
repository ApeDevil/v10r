---
title: "URL state"
description: "Search params are read and written through one typed spec shared by loads and components — invalid input falls back instead of throwing, defaults never reach…"
category: "Architecture & Request Pipeline"
---

# URL state

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 2 partial · **Risk:** low — a wrong mode shows up as a load that never re-runs (shallow for data) or charts that restart on every pick (navigate for view state)

Search params are read and written through one typed spec shared by loads and components — invalid input falls back instead of throwing, defaults never reach the URL, foreign params survive — and every write picks navigate (goto, the load re-runs) or shallow (goto with shallow: true, no load), never raw history.

**When to use:** Use when sort, paging, a search term or a view selection must survive reload, sharing and back/forward.

**Capabilities:** url state · search params · shareable list state · shallow routing · typed query params

[Explore its composition, dependencies, evidence and adoption plan](/ontology/url-search-state)

## Avoid when

- The state is private or sensitive — tokens, emails, anything that must not land in logs, referrers or shared links
- The state is large or structured enough to hit URL length limits; keep it server-side and put an id in the URL

## Alternatives

- **runed useSearchParams or sveltekit-search-params** — prefer when a dependency is acceptable and the app does not need the same spec in its server loads
- **Snapshots (export const snapshot)** — prefer when the state should survive back/forward but must not be shareable

## Docs

- [docs/blueprint/state.md#url-state](/docs/blueprint/state) — The spec, the write-mode table, and why raw history writes are banned ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/state.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/state.md))

## Code

- `src/lib/state/url-state.ts` — urlParam codecs, readUrlState, writeUrlState, urlStateHref ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/url-state.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/url-state.ts))
- `src/lib/state/url-state.svelte.ts` — createUrlState: navigate vs shallow, debounce ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/url-state.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/url-state.svelte.ts))
- `src/routes/[[locale=locale]]/admin/users/list-params.ts` — A route-local spec the load and the page share ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/admin/users/list-params.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/admin/users/list-params.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/url-state.test.ts` — verifies (passed, current) · covers reading-never-throws (partly), fallbacks-not-written · claims: writeUrlState applies a patch over the URL's current state, canonicalises invalid values already in the URL to nothing, round-trips through readUrlState, and urlStateHref renders a same-origin path+query. Integers are clamped into their min/max bounds. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/url-state.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/url-state.test.ts))
- unit-test `src/lib/state/url-state.svelte.test.ts` — partially verifies (passed, current) · covers no-direct-history (partly), fallbacks-not-written (partly) · claims: A debounced navigate write shows the new value at once and navigates once for a burst; shallow writes build on the address bar and, after Back, seed from it rather than page.url. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/url-state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/url-state.svelte.test.ts))
- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A font pick reaches the URL without a load, survives a reload, and the default leaves it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/state/url-history.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-direct-history (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/url-history.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/url-history.gate.test.ts))

## Proof

- [`/showcases/ui/typography`](/showcases/ui/typography) — Shallow: the font picks mirror into the URL
- [`/showcases/analytics/overview`](/showcases/analytics/overview) — Navigate: the range preset re-runs the load

## Invariants

- `shared-spec-read-and-write` [not verified] Search params that a page both reads in its load and writes from its component are parsed and written through one shared spec.
- `reading-never-throws` [partially verified] Reading never throws; an invalid value is the param's fallback.
- `fallbacks-not-written` [verified] A param equal to its fallback is never written, and params outside the spec are preserved.
- `no-direct-history` [partially verified] No code writes view or load state to history directly: both go through goto, shallow for view state. Dropping a secret from the fragment is the one raw write, and it keeps the router's entry state.

## Emulation notes

- Decide the write mode by asking whether any load reads the param — not by whether the URL should change.
- Under shallow writes page.url stays at the loaded URL; read the values from the state object.
- Give the component the same fallback the load parses with, or a param dropped from the URL means two different things.
- Back needs `history: "push"`: writes replace the current entry by default. Push for a pick (a filter, a page), replace while typing.
- Reset the page when a filter changes, in the same write, and clamp a page past the last result on the server.
- A multi-choice filter is one param whose codec joins the chosen values in a fixed order; a repeated param (`?tag=a&tag=b`) is not read. The router binding needs SvelteKit 3 (`goto` with `shallow` and `reset`); the spec itself is framework-free.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [State management](/docs/pattern-library/state-management) — URL search params are shared page state read and written through one typed spec.

**Referenced by**

- [Adaptive spatial rendering](/docs/pattern-library/adaptive-spatial-rendering)
- [Portable interactive experience](/docs/pattern-library/portable-experience)
- [Bounded address space](/docs/pattern-library/bounded-address-space)


---

_Machine-readable record: `url-search-state` in `pattern-library/registry.json`._
