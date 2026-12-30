---
draft: true
---

# Age levels and the age gate

> **This is not age verification in the legal sense.** Nothing here checks how old anyone is. An app
> with content or goods that the law restricts by age needs a real verification service and its own
> legal advice before it opens. Until such a service is connected, 18+ is withheld from everyone.

## The gate

`#lib/server/age-gate/` knows levels and people, not tribes, so an adult product uses it alone.

| Reader | Sees up to |
|---|---|
| signed out, or no proven age | 16; 18+ is withheld |
| proven age level | that level |
| the proof service fails | as if unproven |

Levels 6, 12 and 16 are advice for a reader without a proven age: the level is shown, the content
stays open. A checkbox, a cookie and a date of birth somebody typed prove nothing, so the gate has
no input for them. Admins and authors get no exception.

**Connecting a verification service** means replacing `connected-age-proof.ts`, one object with
`provenAgeLevel(personId)`. It answers a level, never a date of birth or a document.

## Withholding on every surface

The decision is made on the server, before anything about the content is written into an answer.

| Surface | Call |
|---|---|
| Page `load`, link preview (`og:` tags come from the same `load`) | `requireAgeAdmission(level, viewerId)` before returning data; answer its error with 403 |
| API | the same; `AgeRestrictedError` is 403 `age_restricted` and names nothing |
| Search, lists, feeds, sitemaps | `withoutAgeRestricted(items, levelOf, viewerId)` |
| Anything about one tribe seed | `admitTribeReader({ seed, authorAgeLevel, viewerId })` |
| Many tribe seeds | `admittedSeedIds(…)`, one query |

The last two come from `#lib/server/tribe/age/` and use the effective level, the higher one of author
and community. `age-route-coverage.gate.test.ts` fails when an endpoint under `/api/tribe` asks
neither and gives no reason. Withdrawing one's own contribution always stays possible.

A prerendered file or a shared cache has no reader to ask. Content that can reach 18+, by its author
or by votes, must be rendered per request, or its seed type leaves `age` switched off.

## How the community raises a level

| Rule | Value |
|---|---|
| Vote of an account older than 30 days | 4 points |
| Vote of a newer account | 1 point |
| Vote of a banned account | nothing |
| Points a raise needs | 40: ten established accounts, or forty new ones |

A vote for 18+ also counts for every lower level, so the level becomes the highest one that reaches
40 points. One person has one vote and can change or withdraw it. The numbers live in `src/lib/tribe/raise-rule.ts`.

A raise stays when votes are withdrawn or changed. Only an admin undoes it
(`POST /api/admin/tribe/age`), with an explanation that is kept as an `age_undo` decision and in the
audit log. Votes cast before that decision no longer count, so the next vote cannot bring the raise
back by itself. The author's own level is outside the votes and is never lowered.

## Cost

A vote is one transaction, ten per person and minute. It reads the votes of that one tribe, and none
above 18, so the work grows with the voters of a tribe, not with the number of tribes. Reading a seed
adds one lookup by the unique seed index; a list adds one query for all its seeds.
