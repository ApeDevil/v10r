---
title: "ALTCHA proof-of-work captcha"
description: "A self-hosted proof-of-work captcha where the client solves a CPU-bound puzzle and the server verifies the signed challenge via altcha-lib, checks that the…"
category: "Anti-Abuse"
---

# ALTCHA proof-of-work captcha

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — bot/abuse defense; misconfiguration or kill-switch misuse weakens protection

A self-hosted proof-of-work captcha where the client solves a CPU-bound puzzle and the server verifies the signed challenge via altcha-lib, checks that the answer meets the required prefix (altcha-lib 2.0 does not in random mode, later releases do), and accepts it once within five minutes.

**When to use:** Reach for it on public forms that need bot resistance without third-party captcha services or extra user interaction.

**Capabilities:** proof-of-work · hmac verification · replay protection

[Explore its composition, dependencies, evidence and adoption plan](/ontology/proof-of-work-captcha)

**Needs:** conditional key-value-store (when solved challenges must be refused on replay across instances)

## Avoid when

- The attacker can pay for CPU time: proof of work prices each submission, it does not tell a person from a program

## Docs

- [docs/blueprint/abuse/captcha.md](/docs/blueprint/abuse/captcha) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/captcha.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/captcha.md))

## Code

- `src/lib/server/abuse/altcha.ts` — Without the widget: createChallenge, solveChallenge and verifySolution of altcha-lib ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/altcha.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/altcha.ts))
- `src/lib/components/composites/altcha/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/altcha) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/altcha))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/abuse/altcha.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A solved challenge is accepted once: its replay, on this instance or another, and all but one of several simultaneous submissions are refused. A challenge expires after five minutes, before the record of its use does. When Redis fails, one instance keeps accepting solutions and refusing replays. A first use costs one Redis command; an edited or foreign-signed challenge costs none. A correctly derived answer that misses the required prefix is refused without using up its challenge. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/altcha.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/altcha.test.ts))
- unit-test `src/lib/server/abuse/decision.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Without a signing key verification refuses; a production build refuses to start in dry_run or off mode or with a placeholder key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/decision.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/decision.test.ts))

## Proof

- [`/showcases/abuse/captcha`](/showcases/abuse/captcha)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Referenced by**

- [Bot decision & abuse audit](/docs/pattern-library/bot-decision-audit)


---

_Machine-readable record: `proof-of-work-captcha` in `pattern-library/registry.json`._
