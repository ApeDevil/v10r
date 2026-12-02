---
title: "Localized manifest & installability"
description: "The web manifest is served dynamically so name/description follow the Paraglide locale cookie, with maskable icons and an explicit cache header that pre-empts…"
category: "PWA"
---

# Localized manifest & installability

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** PWA · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — static/localized metadata endpoint, no mutation

The web manifest is served dynamically so name/description follow the Paraglide locale cookie, with maskable icons and an explicit cache header that pre-empts the hooks' no-store stamp.

**When to use:** Use when the app must be installable across locales with a manifest that stays consistent with the visitor's language.

**Capabilities:** web manifest · installability

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=web-app-manifest)

## Docs

- [docs/blueprint/pwa.md](/docs/blueprint/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/pwa.md))
- [docs/stack/capabilities/pwa.md](/docs/stack/pwa) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/capabilities/pwa.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/capabilities/pwa.md))

## Code

- `src/routes/manifest.webmanifest/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/manifest.webmanifest) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/manifest.webmanifest))

## Proof

- [`/showcases/pwa`](/showcases/pwa)

---

_Machine-readable record: `web-app-manifest` in `pattern-library/registry.json`._
