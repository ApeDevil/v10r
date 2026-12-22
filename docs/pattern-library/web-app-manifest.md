---
title: "Localized manifest & installability"
description: "The web manifest is prerendered once per language and each page links the manifest of its own language, so name/description follow the page without a cookie…"
category: "PWA"
---

# Localized manifest & installability

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — prerendered localized metadata files, no mutation

The web manifest is prerendered once per language and each page links the manifest of its own language, so name/description follow the page without a cookie or a function run; maskable icons.

**When to use:** Use when the app must be installable across locales with a manifest that stays consistent with the page's language.

**Capabilities:** web manifest · installability

[Explore its composition, dependencies, evidence and adoption plan](/ontology/web-app-manifest)

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))
- [docs/stack/capabilities/pwa.md](/docs/stack/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/pwa.md))

## Code

- `src/routes/[[locale=locale]]/manifest.webmanifest/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/[[locale=locale]]/manifest.webmanifest) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/[[locale=locale]]/manifest.webmanifest))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

---

_Machine-readable record: `web-app-manifest` in `pattern-library/registry.json`._
