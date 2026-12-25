---
title: "Bounded address space"
description: "The number of distinct addresses a non-interactive client can make the server render is finite and small: each public route lists the query parameters a…"
category: "Architecture & Request Pipeline"
---

# Bounded address space

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** implemented (health: 3 stale) · 0/3 invariants verified · **Risk:** low — a misjudged browser loses its query on one navigation (302, never cached)

The number of distinct addresses a non-interactive client can make the server render is finite and small: each public route lists the query parameters a crawler may address, and any other request is redirected to that address before any rendering. A browser keeps the whole address.

**When to use:** Use on any public page whose address carries state (filters, selections, planner conditions, pagination), before it is linked.

**Capabilities:** crawlable address · address-space bound · crawl probe

[Explore its composition, dependencies, evidence and adoption plan](/ontology/bounded-address-space)

## Avoid when

- The route is never linked and never read by crawlers — but a shared link is enough to make it linked

## Alternatives

- **robots.txt and rel=nofollow alone** — prefer when never as the only bound: they bind polite crawlers, and the December 2026 crawl did not need to be impolite to find 50,000 addresses on one page
- **Move the state out of the address (fragment or client state)** — prefer when the state does not need to be shareable

## Docs

- [docs/stack/ops/cost-safety.md](/docs/stack/cost-safety) — Rule 3 and the incident it came from ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/cost-safety.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/cost-safety.md))

## Code

- `src/lib/server/http/crawlable-address.ts` — CRAWLABLE_QUERY ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.ts))
- `src/lib/server/http/crawlable-address.hook.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.hook.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.hook.ts))
- `scripts/perf/crawl-cost.ts` — Walks a local build and reports whether the crawl ends ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/crawl-cost.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/crawl-cost.ts))
- `scripts/cost/site-walk/README.md` — Walks every link of the whole build, rendered pages included, against declared ceilings ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/site-walk/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/site-walk/README.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/crawlable-address.gate.test.ts` — stale · covers query-is-declared (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.gate.test.ts))
- unit-test `src/lib/server/http/crawlable-address.hook.test.ts` — stale · covers redirect-before-work (partly), browser-keeps-address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.hook.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.hook.test.ts))
- unit-test `src/lib/server/http/crawlable-address.test.ts` — stale · claims: Every planner-condition state of a record collapses onto one crawlable address. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.test.ts))

## Invariants

- `query-is-declared` [not verified] A public route that reads the query lists the parameters a non-interactive client may address.
- `redirect-before-work` [not verified] A non-interactive request for a public page off its crawlable address is redirected to it before any style, session or render work.
- `browser-keeps-address` [not verified] A browser navigation and a client-side data request keep the whole address.

## Emulation notes

- Give every listed parameter a small closed set of values, or no link that varies it.
- Measure with a crawl of a local production build: it must end.
- An adopting media archive bounded minted addresses the same way: loader runs fell from one per minted address to one per declared address in its local measurement. Production routing and CDN behavior were not yet observed.
- Check that published links are answered: a dead link costs a function run on every crawl.

## Relationships

**References (context only, never a step)**

- [URL state](/docs/pattern-library/url-search-state) — State in the address is what this bounds.
- [Static delivery](/docs/pattern-library/static-delivery) — What the bound leaves to render is what static delivery could not make a file.
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Containment: an unbounded address space is a defect in its growth classes.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)
- [Static delivery](/docs/pattern-library/static-delivery)
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract)


---

_Machine-readable record: `bounded-address-space` in `pattern-library/registry.json`._
