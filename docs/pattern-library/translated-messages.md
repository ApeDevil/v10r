---
title: "Translated messages"
description: "Compile-time translated messages via Paraglide JS v2 in inlang's message format, authored as per-language JSON files that compile to typed functions."
category: "Internationalization (i18n)"
---

# Translated messages

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Internationalization (i18n) · **Tier:** deep · **Maturity (derived):** implemented (health: 1 invalid-observation · 1 unverified-showcase) · 0/3 invariants verified · **Risk:** low — build-time compiled output, no runtime service

Compile-time translated messages via Paraglide JS v2 in inlang's message format, authored as per-language JSON files that compile to typed functions.

**When to use:** Use when adding or editing any user-facing translatable string.

**Capabilities:** compiled messages · plural variants

[Explore its composition, dependencies, evidence and adoption plan](/ontology/translated-messages)

## Avoid when

- The text comes from editors or the database: compiled messages change only with a release

## Alternatives

- **Translations stored with the content** — prefer when editors change the text without a release

## Docs

- [docs/blueprint/i18n.md](/docs/blueprint/i18n) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/i18n.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/i18n.md))
- [docs/stack/i18n/paraglide.md](/docs/stack/paraglide) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/i18n/paraglide.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/i18n/paraglide.md))

## Code

- `messages/` — generated `src/lib/paraglide/` is gitignored ([GitHub](https://github.com/ApeDevil/v10r/tree/main/messages) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/messages))
- `project.inlang/settings.json` — Languages, base language and message format ([GitHub](https://github.com/ApeDevil/v10r/blob/main/project.inlang/settings.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/project.inlang/settings.json))
- `src/lib/i18n/` — Locale helpers around the compiled messages ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/i18n) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/i18n))
- `src/lib/i18n/plurals.test.ts` — The plural check, reusable with other files ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/plurals.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/plurals.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/i18n/plurals.test.ts` — invalid observation · covers every-plural-form, no-foreign-syntax · claims: No en, de or ru message contains ICU plural or select syntax, and every counted variant message carries each CLDR category of its locale or a catch-all. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/plurals.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/plurals.test.ts))

## Proof

- [`/showcases/i18n`](/showcases/i18n)

## Invariants

- `every-plural-form` [not verified] A counted message has a form for each plural category of its language, or a catch-all.
- `no-foreign-syntax` [not verified] No message uses ICU plural or select syntax, which this message format prints as plain text.
- `locale-is-passed` [not verified] Server code gets the locale as an argument; it never reads it from a page or a global while answering.

## Emulation notes

- Russian needs one, few and many. Take the categories from Intl.PluralRules and let a test compare them with the files, because an English speaker cannot see the gap.
- Name keys by place and purpose (shell_search), not by the English text, or a reworded sentence renames its key everywhere.
- Never glue translated fragments into a sentence; word order differs. One message with parameters per sentence.
- A new key needs a rebuild of the compiled messages; a running dev server may answer 500 until it restarts.
- Let a gate fail on a key that one language lacks. The fallback to the base language hides the hole from everyone who reads English.

## Relationships

**Referenced by**

- [Domain Lexicon](/docs/pattern-library/domain-lexicon)


---

_Machine-readable record: `translated-messages` in `pattern-library/registry.json`._
