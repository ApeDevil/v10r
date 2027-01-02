# Tribe

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Content & Blog · **Tier:** deep · **Maturity (derived):** demonstrated · 0/8 invariants verified, 8 partial · **Risk:** high — publishes words of strangers under their names and hides them again; a wrong rule silences people or leaves harm visible, and hosting such words brings legal duties

A small community around one thing in an app: an article, a recipe, a pattern. People discuss it, rate it, suggest an age level, report it and follow it from a drawer that opens beside it. It starts with the first act of a person, knows the app's data only through a seed type the app registers, and each action can be left out. In technical terms: an embeddable, object-centered community module with contextual discussion and community moderation.

**When to use:** Use when people should discuss, rate and look after single things in an app, and somebody will read the reports. Register your own seed types, give it your own label and switch on only the actions you need.

**Capabilities:** seed-based communities · discussion with an edit window · star ratings with critiques · community reports that hide provisionally · appeal and reversal · one notice per visit · an app's own seed types and label

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/tribe)

**Needs:** required relational-db · conditional external-api (when 18+ content should reach anyone: a verification service proves the age and a seed can carry an age level, by its author or by votes; via age-gate), key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; via rate-limiting)

## Avoid when

- Nobody will read reports and appeals: automatic hiding is provisional and waits for a person
- People need private messages, nested threads, live chat or a feed across everything
- You run a large forum where moderation itself needs teams, queues and roles

## Alternatives

- **Plain moderated comments under your own articles (comments)** — prefer when nobody needs ratings, reports, age levels or notices
- **A hosted comment service** — prefer when readers' data may go to another company and you want no tables of your own
- **A forum product beside the app** — prefer when the talk matters more than the things it is about

## Docs

- `docs/blueprint/tribe/adoption.md` — Which actions to take, seven steps to adopt it with your own label and seed types, cost, and what was not tested ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/tribe/adoption.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/tribe/adoption.md))

## Code

- `src/lib/server/tribe/seed-types.ts` — SeedType and admit: all Tribe knows about an app ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/seed-types.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/seed-types.ts))
- `src/lib/server/tribe/registered-seed-types.ts` — The one list an app fills ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/registered-seed-types.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/registered-seed-types.ts))
- `src/lib/server/tribe/pattern-seed-type.ts` — v10r's own seed type ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/pattern-seed-type.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/pattern-seed-type.ts))
- `src/lib/server/tribe/open-tribe.ts` — The first act opens the tribe (lazy initialization) and holds its row lock ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/open-tribe.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/open-tribe.ts))
- `src/lib/server/tribe/discussion/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/tribe/discussion) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/tribe/discussion))
- `src/lib/server/tribe/rating/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/tribe/rating) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/tribe/rating))
- `src/lib/server/tribe/reporting/` — Threshold, decisions, appeals and the review queue ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/tribe/reporting) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/tribe/reporting))
- `src/lib/server/tribe/follow/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/tribe/follow) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/tribe/follow))
- `src/lib/server/tribe/erase-participation.ts` — Deletes one person's contributions and recounts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/erase-participation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/erase-participation.ts))
- `src/lib/tribe/` — Shapes, limits and the two rules both sides read: raise-rule.ts and report-trust.ts ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/tribe) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/tribe))
- `src/lib/server/db/schema/tribe/` — A tribe points to its seed by type and id, without a foreign key: a polymorphic association ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/schema/tribe) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/schema/tribe))
- `src/lib/components/tribe/TribeEntry.svelte` — What a page places on a seed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/tribe/TribeEntry.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/tribe/TribeEntry.svelte))
- `src/lib/components/tribe/TribeDrawer.svelte` — Loaded on the first press; one control per action that is on ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/tribe/TribeDrawer.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/tribe/TribeDrawer.svelte))
- `src/lib/components/tribe/tribe-fetch.ts` — Where the requests go; the showcase answers them in the browser ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/tribe/tribe-fetch.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/tribe/tribe-fetch.ts))
- `src/lib/server/tribe/first-post-race.postgres.test.ts` — Two first posts at once on real PostgreSQL. This and the other races beside the code are run by hand: bun run test:postgres ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/first-post-race.postgres.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/first-post-race.postgres.test.ts))
- `src/lib/showcases/tribe/demo-tribe.ts` — The showcase's tribe, in memory ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/tribe/demo-tribe.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/tribe/demo-tribe.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/tribe/seed-types.test.ts` — partially verifies (passed, current) · covers app-admits-seeds (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/seed-types.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/seed-types.test.ts))
- unit-test `src/lib/server/tribe/pattern-seed-type.test.ts` — partially verifies (passed, current) · covers app-admits-seeds (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/pattern-seed-type.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/pattern-seed-type.test.ts))
- db-test `src/lib/server/tribe/tribe-tables.pglite.test.ts` — partially verifies (passed, current) · covers counts-match-rows (partly), opens-with-the-first-act (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/tribe-tables.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/tribe-tables.pglite.test.ts))
- db-test `src/routes/api/tribe/tribe-discussion.pglite.test.ts` — partially verifies (passed, current) · covers opens-with-the-first-act (partly), app-admits-seeds (partly), counts-match-rows (partly), way-out-stays-open (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/tribe/tribe-discussion.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/tribe/tribe-discussion.pglite.test.ts))
- db-test `src/lib/server/tribe/rating/rating.pglite.test.ts` — partially verifies (passed, current) · covers counts-match-rows (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/rating/rating.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/rating/rating.pglite.test.ts))
- db-test `src/routes/api/tribe/rating/rating-endpoints.pglite.test.ts` — partially verifies (passed, current) · covers way-out-stays-open (partly), app-admits-seeds (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/tribe/rating/rating-endpoints.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/tribe/rating/rating-endpoints.pglite.test.ts))
- db-test `src/lib/server/tribe/reporting/moderation.pglite.test.ts` — partially verifies (passed, current) · covers hidden-until-a-person-decides (partly), author-knows-and-appeals (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/reporting/moderation.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/reporting/moderation.pglite.test.ts))
- db-test `src/routes/api/tribe/reports/reporting-journey.pglite.test.ts` — partially verifies (passed, current) · covers hidden-until-a-person-decides (partly), author-knows-and-appeals (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/tribe/reports/reporting-journey.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/tribe/reports/reporting-journey.pglite.test.ts))
- db-test `src/lib/server/tribe/follow/follow.pglite.test.ts` — partially verifies (passed, current) · covers one-notice-per-visit (partly), way-out-stays-open (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/follow/follow.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/follow/follow.pglite.test.ts))
- unit-test `src/lib/showcases/tribe/demo-tribe.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The showcase's tribe answers every action in memory without the network, with the module's own rules for raising an age level and hiding a post. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/tribe/demo-tribe.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/tribe/demo-tribe.test.ts))
- browser-test `tests/browser/tribe.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: In Chromium with pretend answers, the drawer opens in one request, takes, edits and deletes a comment by keyboard, and keeps the words of a refused one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/tribe.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/tribe.spec.ts))
- browser-test `tests/browser/pattern-tribe.spec.ts` — partially verifies (passed, current) · covers unopened-costs-nothing (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/pattern-tribe.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/pattern-tribe.spec.ts))
- browser-test `tests/browser/tribe-showcase.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: In Chromium, the showcase goes through every action without a request, says that its members are invented, carries another label and starts again. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/tribe-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/tribe-showcase.spec.ts))

## Proof

- [`/showcases/tribe`](https://www.v10r.dev/showcases/tribe) — Every action with invented members, in your browser only

## Invariants

- `opens-with-the-first-act` [partially verified] Reading a seed stores nothing. The first act opens exactly one tribe for it, also when several people act at once.
- `app-admits-seeds` [partially verified] Tribe knows an app's things only through the seed types it registers. An unknown type, a missing seed and an action that is off are refused before anything is stored.
- `counts-match-rows` [partially verified] Stored counts of members, posts and ratings equal the rows after every change, erasure included.
- `hidden-until-a-person-decides` [partially verified] Trusted reports hide a post or critique only provisionally. New accounts and repeated reports hide nothing, and after a person decided, reports alone do not hide the same words again.
- `author-knows-and-appeals` [partially verified] The author of something hidden or removed reads why and may appeal once. Nobody else sees the reason or the words.
- `one-notice-per-visit` [partially verified] A follower gets one notice for any number of posts, and the next only after looking in.
- `way-out-stays-open` [partially verified] Deleting one's post, withdrawing a rating or vote, leaving and unfollowing work even when the seed is gone or withheld.
- `unopened-costs-nothing` [partially verified] An entry that nobody opens sends no request and loads no code of the drawer. Reading is open to everyone; acting needs a sign-in.

## Emulation notes

- Write describe first. It is all Tribe learns about your data: title, address, author and the author's age level. Leave out what is not public.
- Take the row lock of the tribe at the start of every act. It is what keeps stored counts right when people act at once.
- Start with discussion and reporting, and add the other actions when somebody asks for them.
- Show the count only where the page already has it. A cached page that asks for each seed pays for readers who never open one.
- Keep the way out free of every check but the sign-in, or a withheld seed traps what people wrote.
- Decide who reads the reports before you switch reporting on, and tell people in your terms how to appeal.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Route guards & per-route authorization](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/route-guards.md) — Every act needs a signed-in person and every ruling an administrator. A target's own guards satisfy it.
- [Rate limiting](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/rate-limiting.md) — Each act is limited per person. The target's own limiter satisfies it.

**Composes (constituents of its solution)**

- [Age gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/age-gate.md) — conditional when a seed can carry an age level, by its author or by votes: The tribe asks the gate before it reads or writes anything about such a seed.

**References (context only, never a step)**

- [Comments](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/comments.md) — The smaller choice: flat moderated comments under one app's articles, without votes, reports or notices.
- [Audit log](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/audit-log.md) — A person's ruling on a report is written there in the same transaction.
- [GDPR data rights](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/gdpr-data-rights.md) — Account erasure and the privacy report include what a person gave to tribes.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Referenced by**

- [Age gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/age-gate.md)


---

_Machine-readable record: `tribe` in `pattern-library/registry.json`._
