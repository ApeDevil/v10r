# Age gate

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** deep · **Maturity (derived):** demonstrated · 0/4 invariants verified, 3 partial · **Risk:** high — a surface that forgets to ask shows adult content to children, and withholding alone does not meet the law where proof of age is required

Content carries an age level, and the server withholds 18+ from everyone whose age a verification service has not proven, before anything about it is written into a page, preview, list or answer. A checkbox or a typed date of birth proves nothing. A community may raise a level by votes, never lower it. It is not age verification in the legal sense.

**When to use:** Use when some content or goods in an app are for adults, or parents should see from what age something is suitable. Connect a real verification service before anything the law restricts by age goes online.

**Capabilities:** age levels on content · withholding on the server · replaceable age proof · filtering of lists and previews · age level raised by votes

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/age-gate)

**Needs:** conditional external-api (when 18+ content should reach anyone: a verification service proves the age), relational-db (when a community may raise the level by votes)

## Avoid when

- You need legal age verification out of the box: this withholds, but proves nobody's age
- Every page is a prerendered file or a shared copy, which has no reader to ask
- A warning in front of the content is enough and nothing has to stay closed

## Alternatives

- **A content warning that anyone may click away** — prefer when the content is upsetting but not restricted
- **An age verification service at the front door** — prefer when the whole site is for adults

## Docs

- `docs/blueprint/tribe/adoption.md` — Adopting the age gate alone, in five steps, and what is not tested ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/tribe/adoption.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/tribe/adoption.md))

## Code

- `src/lib/server/age-gate/age-gate.ts` — requireAgeAdmission and withoutAgeRestricted ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/age-gate/age-gate.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/age-gate/age-gate.ts))
- `src/lib/server/age-gate/age-proof.ts` — The contract a verification service fulfils ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/age-gate/age-proof.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/age-gate/age-proof.ts))
- `src/lib/server/age-gate/connected-age-proof.ts` — The one object to replace; today it proves nobody ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/age-gate/connected-age-proof.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/age-gate/connected-age-proof.ts))
- `src/lib/tribe/age.ts` — The levels; the higher one of author and community counts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/tribe/age.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/tribe/age.ts))
- `src/lib/tribe/raise-rule.ts` — Optional: what votes weigh and when they raise a level ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/tribe/raise-rule.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/tribe/raise-rule.ts))
- `src/lib/server/tribe/age/` — Optional: votes, the raise and its undoing ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/tribe/age) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/tribe/age))
- `src/lib/server/tribe/age/raise-race.postgres.test.ts` — Optional: ten votes at once on real PostgreSQL. Run by hand: bun run test:postgres ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/age/raise-race.postgres.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/age/raise-race.postgres.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/age-gate/age-gate.test.ts` — partially verifies (passed, current) · covers adult-content-needs-proof (partly), withheld-before-written (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/age-gate/age-gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/age-gate/age-gate.test.ts))
- unit-test `src/lib/server/age-gate/connected-age-proof.test.ts` — partially verifies (passed, current) · covers adult-content-needs-proof (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/age-gate/connected-age-proof.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/age-gate/connected-age-proof.test.ts))
- unit-test `src/lib/server/tribe/age/age-route-coverage.gate.test.ts` — partially verifies (passed, current) · covers withheld-before-written (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/tribe/age/age-route-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/tribe/age/age-route-coverage.gate.test.ts))
- unit-test `src/lib/tribe/raise-rule.test.ts` — partially verifies (passed, current) · covers votes-only-raise (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/tribe/raise-rule.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/tribe/raise-rule.test.ts))
- db-test `src/routes/api/tribe/age-vote/age-vote.pglite.test.ts` — partially verifies (passed, current) · covers votes-only-raise (partly), withheld-before-written (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/tribe/age-vote/age-vote.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/tribe/age-vote/age-vote.pglite.test.ts))
- browser-test `tests/browser/tribe-showcase.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: In Chromium, the tenth vote for 18 closes the showcase's tribe, and a switch that pretends a proven age opens it. No verification service was asked. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/tribe-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/tribe-showcase.spec.ts))

## Proof

- [`/showcases/tribe`](https://www.v10r.dev/showcases/tribe) — Vote 12, then 18, and see the tribe close

## Invariants

- `adult-content-needs-proof` [partially verified] Content at 18+ is withheld from everyone without a proven age, administrators and authors included, and also while the proof service fails.
- `withheld-before-written` [partially verified] The server decides before anything about the content is written into an answer. A refusal names nothing, and lists leave withheld items out.
- `no-claim-counts` [not verified] Only the connected proof counts. The gate has no input for a checkbox, a cookie or a typed date of birth.
- `votes-only-raise` [partially verified] Votes can raise a level and never lower it. Only an administrator undoes a raise, with an explanation, and the author's own level stays in force.

## Emulation notes

- Ask the gate in the same function that reads the content, so a new surface can't forget it.
- Answer a level from the proof, never a date of birth or a document. The gate needs no more, and you store less.
- Treat a failing proof as no proof.
- Look for every place that repeats the content: previews, search, feeds, sitemap, mails and notices.
- Render content that can reach 18+ per request, or don't let its level change.

## Relationships

**References (context only, never a step)**

- [Tribe](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/tribe.md) — The first consumer: members vote on the level, and the drawer asks the gate.
- [Comments](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/comments.md) — Comments under restricted content are content too: ask the gate before you list them.
- [Route guards & per-route authorization](route-guards.md) — The same place in the request, another question: who someone is, not how old.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Tribe](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/tribe.md) (conditional)


---

_Machine-readable record: `age-gate` in `pattern-library/registry.json`._
