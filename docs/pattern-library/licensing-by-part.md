---
title: "Licensing by part"
description: "Gives hardware, code and docs each the licence that fits, and says it in every file."
category: "Truth & Evidence"
---

# Licensing by part

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 3 partial · **Risk:** medium — a wrong licence is hard to take back once others rely on it; this explains and links, and does not replace a lawyer

Give each part of a project the licence made for its kind of work, and write it where people and tools find it: CERN-OHL for hardware, GPL or MIT for firmware and software, Creative Commons for docs and pictures. First decide whether changed versions must stay open, then pick the licence per part, state it per file or folder, and keep the licences of everything you did not make yourself.

**When to use:** Use when a project is about to be published, when it mixes hardware, code and docs, or when a public repository has no licence or one licence that does not fit every part.

**Capabilities:** licence choice per part · share-alike or permissive · licence per file · name and logo policy · contribution terms

[Explore its composition, dependencies, evidence and adoption plan](/ontology/licensing-by-part)

## Avoid when

- You need an answer for a contract, a dispute or a product you sell: ask a lawyer
- The work stays private and nobody else receives it
- Someone else holds the rights: they choose the licence

## Alternatives

- **One licence for the whole repository** — prefer when it holds one kind of work, for example only software
- **Two licences for the same work, one open and one paid** — prefer when you hold all rights and want to sell closed use; every contributor then has to agree to it
- **A source-available licence that forbids selling** — prefer when commercial use must be excluded; the project is then not open source

## Docs

- [docs/blueprint/open-source/licensing.md](/docs/blueprint/open-source/licensing) — Which licence, what it allows and asks for, three worked examples, several licences in one project ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/licensing.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/licensing.md))

## Code

- `scripts/open-source/licence-coverage.ts` — Which files no licence covers, also with REUSE ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/open-source/licence-coverage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/open-source/licence-coverage.ts))
- `src/lib/server/showcases/open-source/open-source-showcase.ts` — The three parts with licence, reason, rights and duties ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/open-source/open-source-showcase.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/open-source/open-source-showcase.ts))
- `scripts/build/third-party-licenses.ts` — Collects the notices of the packages a website ships ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/build/third-party-licenses.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/build/third-party-licenses.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `scripts/open-source/going-public-check.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers every-file-has-a-licence (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/open-source/going-public-check.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/open-source/going-public-check.test.ts))
- unit-test `src/lib/server/showcases/open-source/open-source-showcase.test.ts` — partially verifies (passed, current) · covers licence-fits-the-work (partly), official-text-counts (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/open-source/open-source-showcase.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/open-source/open-source-showcase.test.ts))
- browser-test `tests/browser/open-source-showcase.spec.ts` — partially verifies (passed, current) · covers official-text-counts (partly) · claims: In Chromium, a visitor picks a part by pointer or keyboard, reads its licence, why, and what others may and must do; the page fits a phone in three languages and asks no server. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/open-source-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/open-source-showcase.spec.ts))

## Proof

- [`/showcases/open-source`](/showcases/open-source) — Pick hardware, firmware or software

## Invariants

- `every-file-has-a-licence` [partially verified] Every published file has a licence, stated in the file, beside it or for its folder.
- `licence-fits-the-work` [partially verified] The kind of work decides the licence: a hardware licence for designs, a software licence for programs, Creative Commons for texts and pictures, and never one for the other.
- `others-keep-their-licence` [not verified] Work by other people keeps its own licence and notice. What may not be passed on is left out and linked instead.
- `permissions-before-contributions` [not verified] An extra permission, for example for a closed library, is settled before the first outside contribution, because afterwards every author has to agree.
- `official-text-counts` [partially verified] An explanation of a licence links the official text, says that the text counts, and is not presented as legal advice.

## Emulation notes

- Start from what you want, not from a licence name: may a changed version be closed? No leads to GPL and CERN-OHL-S, yes to MIT and CERN-OHL-P.
- Alone, accept contributions under the licence of the files they change, and write that one sentence into CONTRIBUTING. A separate agreement costs more than it gives.
- GPL for a website does not reach someone who only runs a changed copy on a server. Take the AGPL if that matters.
- A licence gives away the work, not the name. Say in a short policy what others may call their version.
- No project has been licensed with this record yet. The claims were read against the official texts, and no lawyer has looked at them.

## Relationships

**References (context only, never a step)**

- [Asset rights manifest](/docs/pattern-library/asset-rights-manifest) — Keeps author, licence and source of other people's pictures, fonts and models; this record decides the licence of your own work.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Secure open-source project](/docs/pattern-library/open-source-project) (required)


---

_Machine-readable record: `licensing-by-part` in `pattern-library/registry.json`._
