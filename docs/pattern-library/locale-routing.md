---
title: "Locale routing"
description: "URL-based locale routing using an optional [[locale=locale]] catch-all segment and a param matcher, with the unprefixed default locale (en) 308-redirected…"
category: "Internationalization (i18n)"
---

# Locale routing

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Internationalization (i18n) · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 2 partial · **Risk:** low — routing/redirect logic only

URL-based locale routing using an optional [[locale=locale]] catch-all segment and a param matcher, with the unprefixed default locale (en) 308-redirected from /en/* to keep canonical URLs.

**When to use:** Use when adding or reasoning about localized routes so URLs stay canonical and SEO-safe across locales.

**Capabilities:** locale routing · canonical redirects

[Explore its composition, dependencies, evidence and adoption plan](/ontology/locale-routing)

## Avoid when

- One language with no second one planned: the prefix costs every link a helper

## Alternatives

- **One domain or subdomain per language** — prefer when the languages are run as separate sites with their own content

## Docs

- [docs/blueprint/i18n.md](/docs/blueprint/i18n) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/i18n.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/i18n.md))

## Code

- `src/params.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/params.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/params.ts))
- `src/lib/utils/safe-path.ts` — Refuses a return address outside the site ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/safe-path.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/safe-path.ts))
- `src/hooks.server.ts` — stripBaseLocalePrefix and the locale handle ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))
- `src/lib/i18n/runtime.ts` — The locales and the link helper ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/runtime.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/runtime.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/params.test.ts` (1 selected test group) — verifies (passed, current) · covers known-locales-only · claims: The locale param matcher returns { value } for en, de and ru and returns issues for blog, admin, api, EN, de-DE and the empty segment. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/params.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/params.test.ts))
- unit-test `src/routes/sitemap-blog.xml/sitemap-blog.test.ts` (1 selected test group) — partially verifies (passed, current) · covers only-published-languages-listed (partly) · claims: The blog sitemap names a post only in the locales it is published in. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/sitemap-blog.xml/sitemap-blog.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/sitemap-blog.xml/sitemap-blog.test.ts))
- unit-test `src/lib/utils/safe-path.test.ts` (1 selected test group) — partially verifies (passed, current) · covers redirect-stays-on-site (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/safe-path.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/safe-path.test.ts))

## Proof

- [`/showcases/i18n`](/showcases/i18n)

## Invariants

- `known-locales-only` [verified] The optional first segment matches a supported locale and nothing else, so /blog or /api never becomes a language.
- `one-address-per-page` [not verified] The base language has one address, without a prefix; /en/… answers with a permanent redirect to it.
- `redirect-stays-on-site` [partially verified] The redirect that drops the prefix checks its target, so /en//other.site never leads away.
- `only-published-languages-listed` [partially verified] A sitemap names a page only in the languages it exists in.

## Emulation notes

- The matcher returns the value or undefined. A matcher that returns false matches every segment, because false is a value too.
- Redirect in the first request hook, before sign-in and rate limits, and use 308 so that a post stays a post.
- In Next.js the same rules are a [locale] segment, generateStaticParams for the known languages and a middleware redirect for the base prefix.
- Give every page its hreflang links and a self-pointing canonical; without them the languages compete with each other in search.
- Link through one helper that adds the prefix. A bare /about in a German page sends the reader back to English.

---

_Machine-readable record: `locale-routing` in `pattern-library/registry.json`._
