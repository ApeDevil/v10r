---
title: "Comments"
description: "A flat, per-locale comment system with a short author edit window and admin moderation (hide/unhide/remove)."
category: "Content & Blog"
---

# Comments

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — persists user-generated content, moderation authority

A flat, per-locale comment system with a short author edit window and admin moderation (hide/unhide/remove).

**When to use:** Use when a content page needs reader comments with moderation controls rather than nested threads.

**Capabilities:** per-locale comments · moderation · author edit window

[Explore its composition, dependencies, evidence and adoption plan](/ontology/comments)

**Needs:** required relational-db · conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting)

## Avoid when

- A removed comment owes its author a statement of reasons (hosting services under the EU Digital Services Act): moderation here notifies nobody

## Docs

- `docs/blueprint/blog.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/blog.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/blog.md))

## Code

- `src/lib/server/blog/comments/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/blog/comments) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/blog/comments))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/blog/comments/moderation.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A removed comment stays removed through hide, unhide and an edit already in flight; only the author edits or deletes a comment, inside the window. A hidden comment is seen by its author only, and an unpublished post shows and accepts no comments. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/comments/moderation.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/comments/moderation.pglite.test.ts))

## Proof

- [`/blog`](/blog) (app route, no showcase) — Comment threads on blog posts

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Rate limiting](/docs/pattern-library/rate-limiting) — Posting is rate limited; the target's own limiter satisfies it.
- [Route guards & per-route authorization](/docs/pattern-library/route-guards) — Posting is signed-in only (guardApiUser on the comments endpoint) and hiding, unhiding and removing are admin-only (guardApiAdmin); every comment row references its author's user id. The contract is an authenticated identity plus an admin check: a target's own guards satisfy it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Blog engine](/docs/pattern-library/blog-engine) (optional)


---

_Machine-readable record: `comments` in `pattern-library/registry.json`._
