---
title: "Localized manifest & installability"
description: "The web manifest is prerendered once per language and each page links the manifest of its own language, so name/description follow the page without a cookie…"
category: "PWA"
---

# Localized manifest & installability

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — prerendered localized metadata files, no mutation

The web manifest is prerendered once per language and each page links the manifest of its own language, so name/description follow the page without a cookie or a function run; maskable icons.

**When to use:** Use when the app must be installable across locales with a manifest that stays consistent with the page's language.

**Capabilities:** web manifest · installability

[Explore its composition, dependencies, evidence and adoption plan](/ontology/web-app-manifest)

## Alternatives

- **One manifest with name_localized and description_localized** — prefer when every target browser reads the localized members (Chrome desktop 148 and later only, as of December 2026) and the text may follow the browser's language, not the page's

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))
- [docs/stack/capabilities/pwa.md](/docs/stack/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/pwa.md))

## Code

- `src/routes/[[locale=locale]]/manifest.webmanifest/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/[[locale=locale]]/manifest.webmanifest) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/[[locale=locale]]/manifest.webmanifest))
- `src/lib/pwa/web-app-manifest.ts` — The manifest address of a page's language ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/web-app-manifest.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/web-app-manifest.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/pwa/web-app-manifest.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The prerendered files are exactly the addresses pages link; id, start_url and scope are equal in every language, so a language switch never makes a second app; every icon has its declared size, maskable ones included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/pwa/web-app-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/pwa/web-app-manifest.test.ts))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

---

_Machine-readable record: `web-app-manifest` in `pattern-library/registry.json`._
