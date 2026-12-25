---
title: "Locale routing"
description: "URL-based locale routing using an optional [[locale=locale]] catch-all segment and a param matcher, with the unprefixed default locale (en) 308-redirected…"
category: "Internationalization (i18n)"
---

# Locale routing

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Internationalization (i18n) · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — routing/redirect logic only

URL-based locale routing using an optional [[locale=locale]] catch-all segment and a param matcher, with the unprefixed default locale (en) 308-redirected from /en/* to keep canonical URLs.

**When to use:** Use when adding or reasoning about localized routes so URLs stay canonical and SEO-safe across locales.

**Capabilities:** locale routing · canonical redirects

[Explore its composition, dependencies, evidence and adoption plan](/ontology/locale-routing)

## Docs

- [docs/blueprint/i18n.md](/docs/blueprint/i18n) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/i18n.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/i18n.md))

## Code

- `src/params.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/params.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/params.ts))
- `src/lib/utils/safe-path.ts` — Refuses a return address outside the site ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/safe-path.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/safe-path.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/params.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The locale param matcher returns { value } for en, de and ru and returns issues for blog, admin, api, EN, de-DE and the empty segment. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/params.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/params.test.ts))
- unit-test `src/routes/sitemap-blog.xml/sitemap-blog.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The blog sitemap names a post only in the locales it is published in. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/sitemap-blog.xml/sitemap-blog.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/sitemap-blog.xml/sitemap-blog.test.ts))

## Proof

- [`/showcases/i18n`](/showcases/i18n)

---

_Machine-readable record: `locale-routing` in `pattern-library/registry.json`._
