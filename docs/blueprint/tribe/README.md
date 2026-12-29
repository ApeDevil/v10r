---
draft: true
---

# Tribe

A small community around one thing in an app: a pattern, an article, a recipe. This document is
the contract that the pieces of program #648 build on. The tables, types and input schemas exist;
the endpoints, the interface and the behaviour of the actions do not yet.

| Owner of the fact | Where |
|---|---|
| Tables, constraints, indexes | `src/lib/server/db/schema/tribe/`, one file per table |
| Shapes both sides read | `src/lib/tribe/`, one file per action |
| Input of every endpoint | `src/lib/schemas/tribe/`, one file per action |
| Opening, joining, erasing, seed types | `src/lib/server/tribe/` |
| Words | [naming.md](../../naming.md) |

## Seeds

A tribe seed is a type and an id, nothing else. Tribe never reads the app's own tables. The app
registers each type in `registered-seed-types.ts`: which actions are on, and how to `describe`
seeds (title, address, author, the author's age level). Every write calls
`registeredSeedTypes.admit(seed, action, locale)` first. It refuses an unknown type (400), an
action that is off (403) and a seed that does not exist (404), so nobody can open a tribe about
nothing. One seed has one tribe in all languages.

## Rules every action keeps

1. **Nothing is stored until someone acts.** A read of a seed without a tribe answers
   `summary: null` and writes nothing.
2. **Every act starts with `openTribe(tx, seed)`** inside its transaction. It inserts the tribe or
   finds it, and holds the row lock until commit. `tribe_seed_uniq` makes a second tribe impossible;
   the lock keeps the stored counts right. `first-post-race.postgres.test.ts` proves both, and shows
   two tribes when the constraint is missing.
3. **Counts are stored, never computed on read.** `post_count` counts posts that are visible and not
   deleted, so hiding, restoring and deleting change it in the same transaction.
4. **Posting, rating and voting join the tribe** through `joinTribe`. Reporting and following do not.
5. **The community can raise an age level, never lower the author's.** `effectiveAgeLevel` takes the
   higher one. Only the community level is stored; the author's comes from the seed description. The
   rule for a raise and the gate that withholds content are in [age.md](./age.md).
6. **Lists are bounded and use a cursor.** The limits stand beside the types.

## What the shapes mean when they are empty

| Field | `null` means |
|---|---|
| `TribeOpening.summary` | nobody has acted on this seed |
| `TribeOpening.viewer` | signed out |
| `TribeOpening.discussion` | this seed type has no discussion |
| `PublicTribePost.body` | hidden or removed, and the reader is not its author |
| `JoinedTribe.link` | the seed is gone, or its age level withholds it |

## Endpoints

Planned addresses. Each piece builds its own and declares its cost and rate limit.

| Address | Methods | Input → answer | Piece |
|---|---|---|---|
| `/api/tribe` | GET | `tribeSeedSchema` → `TribeOpening` | #650 |
| `/api/tribe/counts` | GET | `tribeCountsQuerySchema` → counts per seed id | #650 |
| `/api/tribe/posts` | GET, POST | `listTribePostsQuerySchema` → `TribePostPage`; `createTribePostSchema` → `PublicTribePost` | #650 |
| `/api/tribe/posts/[id]` | PATCH, DELETE | `editTribePostSchema` → `PublicTribePost` | #650 |
| `/api/tribe/membership` | POST, DELETE | `tribeMembershipSchema` | #650 |
| `/api/tribe/rating` | PUT, DELETE | `rateSeedSchema`, `withdrawRatingSchema` | #652 |
| `/api/tribe/critiques` | GET | `listCritiquesQuerySchema` → `CritiquePage` | #652 |
| `/api/tribe/age-vote` | PUT, DELETE | `castAgeVoteSchema`, `withdrawAgeVoteSchema` | #653 |
| `/api/admin/tribe/age` | POST | `undoAgeRaiseSchema` | #653 |
| `/api/tribe/reports` | POST | `fileTribeReportSchema` | #654 |
| `/api/tribe/appeals` | POST | `appealDecisionSchema` | #654 |
| `/api/admin/tribe/decisions` | POST | `decideReportSchema` | #654 |
| `/api/tribe/follow` | PUT | `followTribeSchema` | #655 |

My tribes (`/account/tribes`) is a server-rendered account page: `listJoinedTribesQuerySchema` →
`JoinedTribePage`.

The authorization gate reads the role from the address: signed in under `/api/tribe`, admin under
`/api/admin`. Only a **public GET** needs an entry in `PUBLIC_ENDPOINTS`, a protected file, so #650
and #652 need the `authorized` label for their public reads.

## Where each piece registers itself

No piece edits a line another piece edits.

| What | Where | Found by |
|---|---|---|
| Server code | `src/lib/server/tribe/<action>/index.ts` | its own routes, importing that path; `tribe/index.ts` stays as it is |
| Endpoints | the addresses above | SvelteKit |
| Control about the seed | `src/lib/components/tribe/<action>/SeedControl.svelte` (`SeedControlProps`) | the drawer's `import.meta.glob`, in `SEED_CONTROL_ORDER` |
| Control on a post | `src/lib/components/tribe/<action>/PostControl.svelte` (`PostControlProps`) | the drawer's `import.meta.glob` |
| Texts | `tribe_<action>_*` | the `tribe` area of the naming gate |
| Seed types | `registered-seed-types.ts` | #656 alone |

An action without a control is simply absent, so each works without the others.

## Ratings

`src/lib/server/tribe/rating/` changes a rating and the tribe's `rating_count` and `rating_total` in
one transaction, under the row lock of rule 2. The average is `averageStars` of those two numbers, so
a read never touches the rating rows. `rating-totals.postgres.test.ts` runs ratings, changes,
withdrawals and an account erasure at once and compares the totals with the rows; a control without
the lock drifts.

| Request | Effect |
|---|---|
| `PUT` | The whole rating as sent: without a critique, a stored one is cleared. Sending the same again writes nothing |
| `PUT` for a hidden or removed critique | The stars change and count, the words and their state stay; other words are refused (409 `critique_moderated`) |
| `DELETE` | Deletes the rating with its critique, its reports and decisions. The person stays a member. Nothing to withdraw is not an error |

Only a first critique moves `last_activity_at`; stars alone do not. The critique list is newest first,
one keyset page at a time, and holds visible critiques. A signed-in reader finds their own in front of
the first page, also when it is hidden or removed.

Rating and the critique list ask `admitTribeReader` first ([age.md](age.md)). Withdrawing asks neither
the gate nor the seed type, so a person can take their rating back after a seed was withheld,
switched off or removed.

## News and notices

`src/lib/server/tribe/follow/` owns both. The routes of the discussion call it after their response:

- **After a new post**: `announceTribePost(seed, authorId)`. Every follower who is not waiting for a
  visit already gets one `follow` notification, through the person's own notification settings.
- **After a signed-in person opened a tribe**: `recordTribeVisit(seed, userId)`. It ends "New" on My
  tribes and lets the next notice through. It writes only when there is something to end.

One statement claims the followers, so posts at the same moment cannot notify anyone twice
(`single-notice.postgres.test.ts`). A notice names the seed only when its age level admits every reader,
because it also travels by mail. Unfollowing never asks the seed type, so it works for a seed that is gone.

## Moderation

A report names the seed, a post or a critique; one person reports one thing once. A decision is a
row that is never rewritten: what happened, who decided (`system` for an automatic hide, otherwise a
person) and why. The tables refuse an automatic removal, a hide or removal without a reason, and a
person's decision without an explanation. The author reads it as `AuthorDecisionNotice` and can
appeal a hide or a removal once. Nobody is appointed leader by a computed score.

## Personal data

The privacy report lists a person's memberships, posts, ratings, age votes, follows, reports and
appeals. On account erasure `eraseTribeParticipation` deletes their contributions, recounts the
tribes and keeps the reports they filed without name or note, so an open report about someone else
stays open. A decision they took as admin keeps its explanation and loses the person. Membership,
post and rating rows refuse a plain delete of the account, because that would leave wrong counts.

## Known limits

- An author who deletes a reported post takes its words with them. The report stays.
- Withdrawing a rating takes the reports and decisions about its critique with it, because they point
  at the row; the person can then write a new critique.
- My tribes sorts one person's own memberships in memory; the index finds them by person.
- A follower gets one notice until the next visit (`notice_sent_at`), not one per post.
- One post notifies at most 100 followers (`NOTICES_PER_POST`); the others hear of the next one.
- My tribes lists tribes a person joined. Someone who only follows stops following on the seed itself.

## Before this reaches production

Account erasure and the privacy report read these tables on their first request. The schema has to
be applied, with the grants in `scripts/db/changes/poe-stage-8/runtime-role.manifest.sql`, **before**
the deploy ([cloud-database-changes.md](../../stack/ops/cloud-database-changes.md)). The change is
additive.
