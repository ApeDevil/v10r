---
description: "A small community around one thing in an app: comments, ratings, age levels, reports and following, each of them optional."
---

# Tribe: adopting it

A **tribe** is a small community around one thing: an article, a recipe, a pattern. That thing is its
**seed**. A tribe opens with the first act of a person, never in advance. The records are `tribe` and
`age-gate`; an app can take the age gate without a tribe. Try both in the
[Tribe showcase](/showcases/tribe), whose members are all invented. A real one opens from every page of the
[Pattern Library](/docs/pattern-library).

## Known ideas behind it

In technical terms, Tribe is an embeddable, object-centered community module with contextual discussion and
community moderation.

| In Tribe | Known as |
|---|---|
| People gather around one thing they share | [object-centered sociality](https://wiki.p2pfoundation.net/Object-oriented_Sociality); the things are social objects |
| People talk beside the thing, not in a separate forum | contextual discussion, embedded or in-app community. Comments pinned to one spot inside the thing are not part of it |
| One module for any kind of thing | embeddable comment system; you copy the code, there is no iframe |
| A tribe points to its seed by type and id | [polymorphic association](https://docs.gitlab.com/development/database/polymorphic_associations/), so no foreign key guards the seed |
| Nothing is stored until the first act | [lazy initialization](https://www.martinfowler.com/bliki/LazyInitialization.html) |
| Enough trusted reports hide a post until a person decides | community moderation, also [distributed moderation](https://presnick.people.si.umich.edu/papers/chi04/index.html) |

## Which of the three

| You need | Take |
|---|---|
| Plain comments under your own articles, moderated by you | `comments`: one table, no votes, no reports |
| People who rate, discuss, report and follow single things | `tribe` |
| To keep adult content from people whose age is not proven | `age-gate`, with or without the other two |

Tribe is not a forum, a chat or a feed: no replies to replies, no private messages, no live updates and
no score for persons.

## The five actions

| Action | What people do |
|---|---|
| `discussion` | write, edit within five minutes and delete posts; join and leave |
| `rating` | one to five stars, with or without a critique |
| `age` | suggest an age level; ten established votes raise it, none lowers the author's |
| `reporting` | report the seed, a post or a critique; ask why something of theirs is hidden, and appeal once |
| `follow` | get one notice until the next visit |

Each seed type switches on what it needs. An action that is off has no control, and the server refuses it.

## Adopting Tribe

1. **Tables.** Copy `src/lib/server/db/schema/tribe/`. They refer to your user table and to nothing else of
   your app. Give the runtime role its grants before the code that reads them goes live.
2. **Module.** Copy `src/lib/tribe/`, `src/lib/schemas/tribe/`, `src/lib/server/tribe/`,
   `src/lib/server/age-gate/`, `src/routes/api/tribe/`, `src/routes/api/admin/tribe/`, the page
   `/admin/tribe`, and `src/lib/components/tribe/`. Bring the tests.
3. **Your seed types.** In `registered-seed-types.ts`, name each kind of thing, its actions, and how to
   `describe` it. That function is all Tribe knows about your data:

   ```ts
   const recipeSeedType: SeedType = {
     type: 'recipe',
     actions: ['discussion', 'rating', 'reporting'],
     async describe(ids, locale) {
       const recipes = await findPublishedRecipes(ids);
       return new Map(recipes.map((recipe) => [recipe.id, {
         title: recipe.title,
         href: `/${locale}/recipes/${recipe.slug}`,
         authorId: recipe.authorId,
         authorAgeLevel: 0,
       }]));
     },
   };
   export const registeredSeedTypes = createSeedTypes([recipeSeedType]);
   ```

   Leave out what does not exist or is not public, and nobody can open a tribe about it.
   `pattern-seed-type.ts` is the one v10r uses.
4. **Your label.** Place the entry on the page: `<TribeEntry seed={{ type: 'recipe', id }} actions={…} label="Kitchen table" />`.
   The label names the button and the drawer; without one it reads "Tribe". The button adds what is behind it,
   "people talk about this page here"; pass `purpose` where the seed is not the page. Pass `postCount` only where the page has it
   anyway: `/api/tribe/counts` answers for up to 50 seeds at once.
5. **Your app's side.** Replace sign-in guards, rate limiter, notifications and the list of administrators
   with yours. Call `eraseTribeParticipation` when an account is deleted, and add a person's posts, ratings,
   votes and reports to what you hand out on a privacy request.
6. **Your rules.** The numbers are choices, not laws: `raise-rule.ts` (40 points raise an age level) and
   `report-trust.ts` (three trusted reports hide). Say in your terms and privacy policy what is public, who
   decides on reports, and how to appeal. Have it checked by a lawyer.
7. **Someone who looks.** Automatic hiding is provisional. Without a person who reads `/admin/tribe`,
   switch on no action that takes words.

## Adopting the age gate alone

> **This is not age verification in the legal sense.** Nothing here checks how old anyone is. Content or goods
> that the law restricts by age need a real verification service and legal advice first.

1. Copy `src/lib/server/age-gate/`. It imports nothing of Tribe.
2. Give each item an age level: 0, 6, 12, 16 or 18.
3. Call `requireAgeAdmission(level, viewerId)` in the page's `load` and in every endpoint, before any
   data of the item is written into the answer, preview tags included. Filter searches, lists, feeds and the
   sitemap with `withoutAgeRestricted`.
4. Replace `connected-age-proof.ts` with your verification service. It answers a level, never a date of
   birth. Until then 18+ is withheld from everyone, administrators included; lower levels are advice.
5. Render such pages per request. A prerendered file or a shared cache has no reader to ask, which is why
   v10r's pattern pages leave `age` off.

## What it costs

An entry nobody opens costs no request and no tribe code. Opening one is one request with three database
statements plus your `describe`; every list is bounded, and nothing polls or stays connected. Reads
are limited in the server's memory, writes per person.

## What was tested, and what was not

| Level | What |
|---|---|
| PostgreSQL in the test process | Every rule of the five actions, the gate, moderation, erasure and the statements of an opening |
| A real PostgreSQL server, by hand | People who post, rate, vote and report at the same moment |
| Chromium | The drawer and all five actions with pretend answers, by keyboard for the comments; the showcase in three languages |

**Not tested:** real people or real load, a screen reader, Firefox, Safari, a phone, any age verification
service, and an adoption in another project.
