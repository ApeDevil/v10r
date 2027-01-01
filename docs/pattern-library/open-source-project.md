---
title: "Secure open-source project"
description: "Takes a private project public without leaking anything, and keeps it safe afterwards."
category: "Truth & Evidence"
---

# Secure open-source project

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated · 2/6 invariants verified, 2 partial · **Risk:** high — publishing cannot be undone; the order of work, two checks and a person's decision stand between a mistake and the public

Take a project from a private repository to a public one without leaking anything, and run it safely afterwards. Clean it while it is private, give each part a licence, check it, publish one fresh commit without the old history, check the arrived copy, and let a person make it public. From then on strangers can write in it, and nothing they write starts an agent.

**When to use:** Perform before a private project, its website included, becomes public: software, firmware, hardware designs or docs. It is written for one maintainer who works with AI agents.

**Capabilities:** open source release · going public check · fresh public history · solo maintainer routine

[Explore its composition, dependencies, evidence and adoption plan](/ontology/open-source-project)

## Avoid when

- The code may not be published at all: an employer, a customer or a contract owns part of it
- The project is already public and only the licence or the handling of strangers' text is missing: take that record alone
- Only a finished product should be public, not its source

## Alternatives

- **Rewrite the old history and publish it** — prefer when the history itself is worth showing, few people ever committed, and somebody can check every old version, branch and tag
- **Keep the repository private and publish releases only** — prefer when people should use the work but not change it
- **Start in public from the first commit** — prefer when the project is new: then there is no private past to clean

## Docs

- `docs/blueprint/open-source/README.md#the-checklist` — The whole way as one ordered checklist, and what was run ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/README.md))
- [docs/blueprint/open-source/publishing.md](/docs/blueprint/open-source/publishing) — Cleaning, the check, the fresh commit, settings and backups ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/publishing.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/publishing.md))

## Code

- `scripts/open-source/` — The going public check ([GitHub](https://github.com/ApeDevil/v10r/tree/main/scripts/open-source) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/scripts/open-source))
- `docs/blueprint/open-source/templates/README.md` — Files to copy into the new repository ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/open-source/templates/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/open-source/templates/README.md))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `scripts/open-source/fresh-history.test.ts` — partially verifies (passed, current) · covers private-history-stays-private (partly) · claims: A file removed before publishing, an untracked file and the private author's name do not reach the published repository. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/open-source/fresh-history.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/open-source/fresh-history.test.ts))
- unit-test `scripts/open-source/going-public-check.test.ts` — verifies (passed, current) · covers findings-hide-values, exceptions-have-reasons, checked-before-and-after (partly) · claims: It finds planted keys, home paths, addresses, private links, files without a licence and large files, passes a clean example, and changes nothing in the checkout. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/open-source/going-public-check.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/open-source/going-public-check.test.ts))
- browser-test `tests/browser/open-source-showcase.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The page names the four rules for going public and says that no project has gone through all of it yet. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/open-source-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/open-source-showcase.spec.ts))

## Proof

- [`/showcases/open-source`](/showcases/open-source) — The four rules for going public, below the licences

## Invariants

- `private-history-stays-private` [partially verified] Private history is never published: the public repository starts from one fresh commit, and no private commit, branch or tag reaches it.
- `person-makes-public` [not verified] A human makes a repository public. No agent and no workflow does.
- `checked-before-and-after` [partially verified] The going public check has no open finding before the fresh commit and again on a new clone of what arrived; what it could not read counts as a finding.
- `findings-hide-values` [verified] A finding names file, line and kind, and never prints the value it found.
- `committed-key-replaced` [not verified] A key that was ever committed is revoked and replaced, also when the old history is never published.
- `exceptions-have-reasons` [verified] A finding is accepted only by a written exception with a reason and an exact count. A comment in the code cannot silence the check.

## Emulation notes

- No project has gone through the whole checklist yet. The check and the fresh commit were tested on planted examples; LYNXware is meant to be the first real one.
- Alone, do it on one or two free days and leave the switch to public for another day. Nothing is lost by waiting, and nothing can be taken back afterwards.
- Write a public version of the agent instructions instead of trimming the private one: what is left after trimming still draws a map.
- Keep the private repository as an archive, and never add it as a remote of the public checkout: one push of an old branch brings everything along.
- A clean check means that no known pattern was found. Read what a scan cannot decide by hand.
- Without v10r at hand, a secret scanner, a search for home paths and addresses, and reuse lint cover most of the check.

## Relationships

**Composes (constituents of its solution)**

- [Licensing by part](/docs/pattern-library/licensing-by-part) — required: Without a licence nobody else may copy or change the work, so a public repository without one is not open source.
- [Contributions from outside](/docs/pattern-library/outside-contributions) — required: Once a repository is public, strangers can write in it, and agents may read what they write.
- [Asset rights manifest](/docs/pattern-library/asset-rights-manifest) — conditional when the project passes on pictures, fonts, sounds or models made by others: Each such file needs its author, licence and source on record before it is published.

**References (context only, never a step)**

- [Encryption key ring](/docs/pattern-library/encryption-key-ring) — Keys that were ever committed are replaced before publishing; this shows how to change a key without losing what it protects.


---

_Machine-readable record: `open-source-project` in `pattern-library/registry.json`._
