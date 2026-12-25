# Projected cost against the evidence on record

How far the cost model of #312 and #531 is from the production days that were already saved (EX-32,
#536, base `f69b700`). Nothing was read live. The input is 21 billing days, 30 November to 20 December
2026, two days of the crawler census and the database hours, all saved by earlier goals.

**Decision.** Keep the model, and read its central figures for busy days as too high.

- Its cost of a run (5.4 times the December mix) was fitted to one day. A second day it had never seen,
  at about the same volume, gives 5.2. So it holds at 2,000 to 5,000 runs a day.
- It does not hold above that. From 5,000 runs a day the median is 1.5 to 1.9. The crawler-heavy and the
  burst month of #531 are therefore probably about half as expensive as shown. Both, and the normal
  month, still miss €0.01 a day by about five times or more.
- No constant was changed: every day here is older than lazy sign-in code (#377), which should lower
  exactly this factor. **Financial verification stays open under #307.**

```bash
node --experimental-strip-types scripts/cost/historical-reconciliation/run.ts                   # synthetic template
node --experimental-strip-types scripts/cost/historical-reconciliation/run.ts <evidence.json>   # a private file
bunx vitest run --project unit scripts/cost/historical-reconciliation
```

No build and no network is needed. Real amounts stay outside the repository; below are only ratios,
**observed over predicted**, where ×1 is agreement.

## Units, at the same number of function runs

Each day is compared with what the model says for exactly its number of runs, so traffic does not
count as an error. 20 of the 21 days were settled; the other was read too early and is left out.

| Runs a day | Days | Cost of a run, low / **median** / high |
|---|--:|--:|
| under 2,000 | 2 | 6.9 / **9.8** / 12.7 |
| 2,000 to 5,000 | 2 | 5.2 / **5.3** / 5.4 |
| 5,000 to 50,000 | 4 | 1.2 / **1.9** / 3.2 |
| 50,000 and more | 12 | 0.9 / **1.5** / 3.1 |

The likely reason is the start of a fresh instance (#319): on a quiet day few requests share one.

20 December, the one whole settled day whose storage is also known:

| Unit | Observed over predicted | What it tells |
|---|--:|---|
| Active CPU | 9.1 | the mix rate is far too low at this volume |
| Provisioned memory | 13.7 | the same, more strongly |
| Origin transfer | 0.47 | the mix rate is too high |
| Function storage | 0.98 | agrees; its rate came from days just before |
| Total at the mix rate | 2.6 | |
| Total at the factor 5.4 | 1.00 | **no check**: the factor was fitted to this day |
| Bill against its own units and unit prices | 1.00 | the price list is right |

The factor 5.4 describes the sum. Applied to each part, as the model does, it gives too little compute and
about eleven times too much origin transfer. Use it for totals, not to say which part is largest.

## What it changes in the modeled months

The run cost of #531 with the factor of each day's volume instead of 5.4 everywhere. Storage and
releases are unchanged.

| Month | #531, central | Change, low / median / high | With the median |
|---|--:|--:|--:|
| normal | €0.070 | −0.023 / −0.019 / −0.011 | about €0.05 |
| crawler-heavy | €0.137 | −0.080 / −0.066 / −0.042 | about €0.07 |
| burst | €0.128 | −0.071 / −0.059 / −0.036 | about €0.07 |

The normal month is less certain than its row: its ordinary days have about 5,100 runs, just over a band
edge. With the factor of the band below they change almost nothing, and the month stays near €0.070.

## Demand and quotas

| Measure | Observed over modeled quiet day | Over modeled ordinary day |
|---|--:|--:|
| Function runs, 20 December | 1.3 | 0.60 |
| Edge requests, 20 December | 5.0 | 3.5 |
| Database awake, 20 December | 0.92 | 0.90 |
| Database awake, the five days before | 0.74 to 0.92 | 0.73 to 0.90 |

- **Function runs** fall between the two modeled days. That build still ran functions for some pages
  that are files today, so today's number should be lower.
- **Edge requests** were above even the model's high end for crawlers, three times the central one. The
  saved figure for the next day was lower than a quiet day. One day says nothing about a month.
- **Database compute**: at the pace of 1 to 23 December a 30-day month uses 119 % of the free hours; the
  model says 58 / **146** / 180 %. Both say the hours run out. After #377 went live a nine-hour sample
  without a night ran at a pace of about 47 %, below the model's low end, and is too short to use.

## What is missing

| Missing | Effect | What would close it |
|---|---|---|
| Two settled days on the revision now live | nothing here verifies today's cost | the read planned in #307 |
| Deployment Storage of this project | only a team total is billed; it is left out of every total here | a split by project from Vercel |
| CDN requests and transfer of a whole month | the 128 % of #531 is unchecked | a month of the crawler census |
| Redis commands a month | the quota was used up on 3 December and refused calls are not counted | a month that starts with a free quota |
| Retained deployments and bundle size, except on 20 December | storage is checked once | noting both with each billing read |
| Visitors | runs cannot be split into people and crawlers | not planned |

## The input

[`evidence-template.json`](evidence-template.json) is synthetic, marked so, and shows every field. Copy it
outside the repository, set `origin` to `historical` and fill it from saved reports:

- `functionRuns`, `activeCpuHours`, `memoryGbHours`, `originGb`, `buildMinutes`: `billing-units.ts` on the saved
  day. `meteredUsd` is the project's cost without Deployment Storage.
- `state` is `settled` only when the day was read at least 23 hours after it closed. `revisions` counts those
  live that day; `cost:settled` shows both.
- `calibrated` names what the day was used to fit: `unitRates`, `storageRates` or `runFactor`. Such a day is
  shown as not held out, because its agreement proves nothing.
- An unknown value is `null`, never 0. It is then listed as missing.

The reader refuses any other field and any label but `day-1`, `day-2` and so on, so names, dates and revisions
stay out. Keep the printed result of a real file private too: a ratio to a public model can be turned back.

## How it was checked, and its limits

- Tests feed a day that is exactly what the model says and get ×1 for every unit, plant a tripled CPU figure and
  find it in that unit alone, and refuse files with names, dates or missing units.
- 15 of the 20 settled days had several revisions, and until 19 December most heavy traffic was crawlers on
  rendered pages. The volume table mixes both effects; it is a pattern, not a law.
- Volume bands were chosen after seeing the days. The two lowest hold two days each.
- The one-revision days before 20 December were counted by the absence of build minutes.
