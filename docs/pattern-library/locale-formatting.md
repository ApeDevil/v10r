---
title: "Formatting & CLDR plural correctness"
description: "Locale-explicit date, number, currency, percent, and relative-time formatting on the native Intl API: the server uses a fixed region per language, the browser…"
category: "Internationalization (i18n)"
---

# Formatting & CLDR plural correctness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Internationalization (i18n) · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — presentation formatting only

Locale-explicit date, number, currency, percent, and relative-time formatting on the native Intl API: the server uses a fixed region per language, the browser the reader's own.

**When to use:** Use whenever displaying a date, number, currency, or relative-time value that should format per the visitor's locale.

**Capabilities:** locale formatting · cldr plurals

[Explore its composition, dependencies, evidence and adoption plan](/ontology/locale-formatting)

## Avoid when

- Text must be identical in the server's HTML and the browser: pass a full locale tag to Intl instead.

## Docs

- [docs/blueprint/i18n.md](/docs/blueprint/i18n) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/i18n.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/i18n.md))

## Code

- `src/lib/i18n/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/i18n) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/i18n))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/i18n/formatting.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Dates, numbers, currency and relative times follow the given language, with Russian day forms and an explicit time zone. A server ignores the host's own languages; a browser uses the reader's region only for the page's language. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/formatting.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/formatting.test.ts))

## Proof

- [`/showcases/i18n`](/showcases/i18n)

---

_Machine-readable record: `locale-formatting` in `pattern-library/registry.json`._
