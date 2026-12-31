---
draft: true
---

# Tribe

A small community around one thing in an app: a pattern, an article, a recipe. This document is
the contract that the pieces of program #648 build on. What another app takes and
replaces is in [adoption.md](./adoption.md), the published page.

| Owner of the fact | Where |
|---|---|
| Tables, constraints, indexes | `src/lib/server/db/schema/tribe/`, one file per table |
| Shapes both sides read | `src/lib/tribe/`, one file per action |
| Input of every endpoint | `src/lib/schemas/tribe/`, one file per action |
| Opening, joining, erasing, seed types | `src/lib/server/tribe/` |
| Reading, posting, membership | `src/lib/server/tribe/discussion/` |
| Words | [naming.md](../../naming.md) |

## Seeds

A tribe seed is a type and an id, nothing else. Tribe never reads the app's own tables. The app
registers each type in `registered-seed-types.ts`: which actions are on, and how to `describe`
seeds (title, address, author, the author's age level). Every write that adds something calls
`registeredSeedTypes.admit(seed, action, locale)` first; deleting one's own post and leaving do not,
so a person can withdraw from a seed that is gone. It refuses an unknown type (400), an
action that is off (403) and a seed that does not exist (404), so nobody can open a tribe about
nothing. One seed has one tribe in all languages.

v10r allows one type, `pattern` (`pattern-seed-type.ts`): every record of the pattern library, with every
action but `age`, because its pages are prerendered. It looks the library up on the first use, so a
request that names no pattern does not load it. `PATTERN_SEED_ACTIONS` is read by the page and the server.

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

## Discussion

- The first post opens the tribe, adds its author as first member and counts itself, in one
  transaction. Joining adds nothing to a seed without a tribe: it is refused (`tribe_not_open`).
- A repeated `clientNonce` answers the first post again (200 instead of 201). It does not rejoin an
  author who left, and it does not bring back a post that was deleted.
- Posts come newest first. The cursor carries the creation time in microseconds and the id; a
  JavaScript date would lose the microseconds and skip posts.
- A hidden or removed post stays in the list with its status and without its words, except for its
  author.
- An author can edit for `TRIBE_POST_EDIT_WINDOW_MS`, while the post is visible: afterwards people
  have answered it, or moderation has to judge what was reported.
- Reading, posting, editing and joining pass the age gate. Deleting one's own post and leaving do not.
  Counts stay open: they are numbers, the same for everyone.
- Leaving keeps the person's posts, rating and vote.

What one request costs at most, whatever the size of the tribe:

| Request | Database | Limit |
|---|---|---|
| Opening | 3 statements, 21 posts | 120 a minute per client, 1,200 per instance, shared by all reads |
| Page of posts | 2 statements, 21 posts | same |
| Counts | 1 statement, 50 tribes; one CDN copy for everyone, 60 s | same, only past the CDN |
| New post | 1 statement, 1 transaction | 5 a minute, 30 an hour per person |
| Edit, delete, join, leave | 1 transaction and 1 statement, or 4 statements | 20 a minute per person, together |

After the answer, an opening by a signed-in person adds two updates that mostly match nothing, and a
new post adds the notices below.

`describe` comes on top and is the app's own cost. The read limits count in process memory, so
reading spends nothing of the Redis allowance.

## Endpoints

A seed in a query is `type` and `id`; counts repeat `id`. A refusal answers
`{ error: { code } }` with the kind of the error as its code.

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
| `/api/tribe/decisions` | GET | `decisionNoticeQuerySchema` → `AuthorDecisionNotice` | #654 |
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
| Seed types | `registered-seed-types.ts` | the endpoints, by the type's name |

An action without a control is simply absent, so each works without the others.

## The entry point and its drawer

`TribeEntry` (`#lib/components/tribe/index.ts`) is what a page places on a seed: a button that says
"Tribe: people talk about this page here", with the count where the page already has it. It takes `seed`, the
`actions` the app switched on, `postCount`, an own `label` and an own `purpose`, the words after the label.
Before a press it loads no tribe code and sends no request.

A press before the page's scripts run is not lost: the button is also the invoker of a native popover, which the
browser opens by itself. It says that the tribe is opening, or that this failed; on mount the entry finds it open and loads the
drawer. Closing it, by Escape or a press elsewhere, withdraws the wish. Opening costs one
`GET /api/tribe`, every older page one more, and the conversation is read again after a post, a
deletion, joining and leaving.

| Place in the drawer, from the top | Who fills it |
|---|---|
| Name, close | the app's `label` |
| Members, join or leave | `discussion`, once the tribe exists |
| Controls about the seed: rating, age, follow, reporting | each action's `SeedControl.svelte` |
| Writing, then the posts, newest first | `discussion` |
| Controls on a post, after edit and delete | each action's `PostControl.svelte` |

Every control sends its requests through `usedTribeFetch()`, which is `apiFetch` unless a parent called
`answerTribeRequestsWith`. The showcase does: its demo tribe answers the same addresses in memory, with
the module's own `raise-rule.ts` and `report-trust.ts`. A control learns from `actions` what else is on; the
critique list offers a report only with `reporting`.

A `403` with the code `age_restricted` empties the drawer down to a short explanation. A refused post
keeps its words, and a repeated one keeps its `clientNonce`. After its own act a control calls
`refresh`, which reads again as many pages as the reader had open.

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

**Whose report counts** (`report-trust.ts`). A report by someone who is not a member, or joined less
than 7 days ago, waits for a person and never hides anything. A member's report weighs 1, or 2 after
three upheld reports, or 0 once dismissed reports exceed upheld ones by more than two. Weights that
add up to 3 hide a post or critique. The weight is worked out when a report arrives, is shown to
nobody and gives no title.

**An automatic hide is provisional.** It stays in the review queue until a person decides. After a
person has decided, reports alone do not hide the same words again; an edit makes them count again.

**Child safety does not wait.** The first such report about something tells every administrator at
once and leads the queue. It does not hide the content by itself, because one false report would
then be enough to silence anyone. Someone who already reported for another reason may still raise
their report to child safety.

**A person decides** on `/admin/tribe`. Every ruling needs an explanation, is a `tribe.decision` row
and an audit event in one transaction, and can be reversed: a removal keeps the words, and only their
author and administrators can read them. Restoring turns the reports behind the hide into dismissed ones,
which is what corrects a reporter's weight.

**Seed types do not gate the way back.** Filing calls `admit`; appeals, notices and rulings do not,
so they still work when a seed is gone or its type is turned off. None of them asks the age gate:
withheld content stays reportable, and no answer shows any of it.

| Endpoint | Limit | Most work per request |
|---|---|---|
| `POST /api/tribe/reports` | 10 an hour per person; 10 alerts an hour in all | 50 trusted reports weighed |
| `POST /api/tribe/appeals` | 10 an hour per person | one decision |
| `GET /api/tribe/decisions` | 30 a minute per person, asked only on a click | one notice |
| `POST /api/admin/tribe/decisions` | 60 a minute per administrator | one target's reports |
| `/admin/tribe` | administrators | 25 cases, 5 reports and 5 decisions each |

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
