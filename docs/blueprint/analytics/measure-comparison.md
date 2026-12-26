---
description: "One admin table shows every analytics count with its unit, its population and what it leaves out."
---

# Measure comparison

The admin Human view (`/admin/analytics/human`) ends its traffic section with a **measure
comparison**: every analytics count in one window, with its unit, its population, what it
cannot see and how fresh it is, beside the Vercel Web Analytics cross-check. It exists because
the dashboard's numbers were read against each other (396 confirmed pageviews, ~100k
unconfirmed, 28,765 bot hits, 39 % consent, 213 Vercel pageviews) although they count different
things in different windows ([cost-attribution-census.md](./cost-attribution-census.md),
[privacy-semantics-assessment.md](./privacy-semantics-assessment.md) § 4).

It adds no collection, no identifier, no join key and no import. It reads the aggregates the
lanes already keep, in one statement, only when an admin opens the view.

## The rules it enforces

| Rule | Where it holds |
|---|---|
| One window: UTC calendar days from `from` 00:00 to now, the last day partial | `measureWindow`; inputs read for another window are refused |
| Six groups that are never added or divided across: requests, script-confirmed audience, unknown traffic, machine activity, resource costs, consented experience | `MEASURE_KINDS` |
| A share only of a part over its whole, in the same unit; no share over a zero denominator | `comparable`, `shareOf`; a share definition that breaks it throws |
| What is not collected or not imported says so, instead of showing 0 | states `not-collected`, `not-imported` |
| A buffered lane with nothing in the database is `unknown`, not 0; one whose newest day is older than yesterday is stale | `flushed` measures (rendered requests, declared bot hits) |
| "Confirmed" means the page ran our script, never that a person was present | labels say *script-confirmed* |
| Consent coverage is a description of the data, not a target: no "low" or "moderate" verdict | headline card and caveat |

Code: `src/lib/server/analytics/measure-comparison.ts` (the model),
`src/lib/server/db/analytics/measure-inputs.ts` (the one read), the route's `measure-copy.ts`
(labels, rendered on the server so the view adds no client message code).

## Comparing with Vercel Web Analytics

Vercel's numbers stay in Vercel. They are compared by hand, and only like with like:

1. **Cohort.** Vercel's script loads only after analytics consent. Compare it with *consented*
   pageviews and visitors, never with script-confirmed totals or rendered requests.
2. **Dates and time zone.** Set Vercel's range to the same calendar days and check which zone
   its dashboard uses; every first-party day is UTC. If the zones differ, compare whole weeks,
   not single days.
3. **Environment.** Production only in both. First-party dev traffic is gated; preview
   deployments are not in the production project.
4. **Route scope.** Vercel counts every page that loads its script. First-party counts public
   pages; rendered requests count only rendered routes.
5. **Visitor identity.** Vercel keeps a visitor for 24 hours; ours is a keyed hash of address
   and browser under a new key every UTC day (#198), so over several days both count
   visitor-days, in different windows and time zones. Visitors agree on a single day at most.
6. **Operator.** First-party audience excludes the operator's paired and tagged traffic and
   shows it as its own count; Vercel does not exclude it.
7. **Blocking.** Content blockers stop both. Both audiences are floors; a gap between them is
   not a measure of blocking.

A difference that remains after these seven steps is a finding to explain (consent wiring,
routing, a stale flush), not a count of people.

## What the view cannot see

| Not visible | Why | What would see it |
|---|---|---|
| Unconfirmed renders below consent, separately | they are part of the rendered request counter, without an identifier (#168) | nothing, by design |
| File pages read without our script | files run no server code; a blocked or absent ping leaves no trace | nothing, by design |
| Crawler fetches of files | files run no code; the bot lane sees rendered routes only | CDN logs per user agent (paid) |
| Cost per measure | Vercel bills CPU, transfer and invocations per project | Vercel's usage page; rendered requests are a lower-bound proxy |

## Cost of the view

One read statement per view, over indexed date ranges of tables the lanes already keep; deferred,
so it never delays the page. No write and no buffer flush (the Bots view flushes its own lane).
The admin live feed stops polling while its tab is hidden.

## Related

- [privacy-semantics-assessment.md](./privacy-semantics-assessment.md) § 4 — metric definitions
- [cost-attribution-census.md](./cost-attribution-census.md) — candidates C3, C6, C7
- [activation.md](./activation.md) — the lanes and pings counted here
