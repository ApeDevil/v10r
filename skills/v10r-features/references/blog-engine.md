# Blog engine

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** deep · **Maturity (derived):** proven (health: 1 unverified-showcase) · 5/5 invariants verified · **Risk:** medium — persists content revisions across locales, multi-author permissions

A DB-backed blog system with posts, immutable revisions, and locale-aware publishing supporting multiple authors.

**When to use:** Use when building a real content/blog section that needs draft/publish workflows and per-locale revisions.

**Capabilities:** post revisions · locale-aware publishing · multi-author drafts

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/blog-engine)

**Needs:** required relational-db · conditional object-storage (when posts carry uploaded images) · optional key-value-store (via rate-limiting)

## Avoid when

- A handful of posts by one developer: markdown files in the repository, built into pages, need no database

## Alternatives

- **Markdown files built into static pages** — prefer when the authors work in the repository and a release per post is fine
- **A hosted content system** — prefer when editors need previews, roles and media handling from day one

## Docs

- `docs/blueprint/blog.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/blog.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/blog.md))

## Code

- `src/lib/server/blog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/blog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/blog))
- `src/lib/components/blog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/blog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/blog))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/blog/publication.pglite.test.ts` (4 selected test groups) — verifies (passed, current) · covers readers-see-published, unrendered-is-not-published, own-images-only, unpublish-keeps-thread, addresses-are-real · claims: Readers get the published revision of their locale; a later draft stays out of the post page. A revision that could not be rendered is refused, publishing makes the post's own images public and no other author's, and a commented post can be unpublished. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/blog/publication.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/blog/publication.pglite.test.ts))

## Proof

- `/blog` (app route, outside the showcase catalog)

## Invariants

- `readers-see-published` [verified] Readers get the published revision in their language; a later draft stays out of sight.
- `unrendered-is-not-published` [verified] A revision that could not be rendered keeps its text and cannot be published.
- `own-images-only` [verified] Publishing makes the post’s own images public and never another author’s.
- `unpublish-keeps-thread` [verified] A post with comments can be taken offline, and its thread stays.
- `addresses-are-real` [verified] The list of public addresses names a post only in the languages it is published in, and no draft.

## Emulation notes

- Never edit a published text in place. Save a new revision and move one pointer; the way back is the same pointer.
- Render the markdown when it is saved and store the HTML. Readers then cost one read, and a broken text fails for its author and not for them.
- Start with one language and one author if that is what you have: the revision table and the published pointer are the part worth taking.
- Give every post a stable address and redirect the old one when its title changes.

## Relationships

**Composes (constituents of its solution)**

- [Markdown pipeline and custom syntax](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/markdown-pipeline.md) — required: Post bodies render through the markdown pipeline.
- [Comments](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/comments.md) — optional when readers should discuss posts: Comments are an enhancement of a post page; publishing works without them.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `blog-engine` in `pattern-library/registry.json`._
