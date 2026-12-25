# A month of demand and cost, modeled offline

What a normal, a crawler-heavy and a burst month ask of the free allowances and add to the Vercel
bill (EX-27, #531, base `721d1d1`, assumptions `2026-12-25`). It joins the daily model of #312 and
#335 (program #307), the service work of #416 and the crawler walk of #441. No provider, bill or
network is read. **Every figure is modeled; none is a bill or a saving.**

**Decision.** €0.01 a day stays an ambition for a deployment nobody uses much, not a target for one
with visitors. No modeled month reaches it, not even with every assumption at its cheap end
(€0.0109). Keep files for crawler pages: that choice moves the bill more than any other modeled here.

```bash
NODE_ENV=production bun run build
node --experimental-strip-types scripts/cost/monthly-demand/run.ts   # a few seconds; --json <file> keeps all numbers
bunx vitest run --project unit scripts/cost/monthly-demand           # the hand-checked fixtures
```

The run stops when a request class of `cost:daily` is no longer answered as declared.

## Months

30 days each, from the synthetic days of `daily-workload.ts` (`month-fixtures.ts`).

| Month | Days |
|---|---|
| normal | 20 quiet (about 300 visitors), 10 ordinary (about 1,000) |
| crawler-heavy | 15 quiet, 5 ordinary, 10 with a crawler wave of 500,000 requests |
| burst | normal, with one day at 20 times the ordinary visitors and one at 10 times |

## Three kinds of cost, kept apart

Cells read low / **central** / high: every assumption at its cheap end, its central value, its
expensive end. The ends are corners, not likely months.

**Fixed.** Vercel Pro, $20 a month. Neon and Upstash are on free plans. Not part of the €0.01.

**Marginal.** Vercel usage before the $20 monthly credit, which the whole team shares. While the
credit lasts, this usage adds nothing to the invoice.

| Month | Function runs | A month | A day | Share of the credit |
|---|--:|--:|--:|--:|
| normal | 52,540 / **99,377** / 248,590 | $0.39 / **$2.24** / $6.37 | €0.011 / **€0.070** / €0.212 | 2 % / **11 %** / 32 % |
| crawler-heavy | 69,378 / **221,399** / 856,840 | $0.45 / **$4.39** / $17.11 | €0.013 / **€0.137** / €0.570 | 2 % / **22 %** / 86 % |
| burst | 105,180 / **204,657** / 459,150 | $0.57 / **$4.09** / $10.09 | €0.016 / **€0.128** / €0.336 | 3 % / **20 %** / 50 % |

**Quotas.** Share of a month's allowance. Above 100 % it ends early if spending is even.

| Month | Neon compute, 100 CU-h | Upstash, 500,000 commands | CDN requests, 1 million | CDN transfer, 1 TB |
|---|--:|--:|--:|--:|
| normal | 58 % / **146 %** / 180 % | 6 % / **9 %** / 47 % | 65 % / **128 %** / 344 % | 2 % / **6 %** / 58 % |
| crawler-heavy | 59 % / **157 %** / 180 % | 7 % / **11 %** / 56 % | 296 % / **589 %** / 1,716 % | 8 % / **26 %** / 305 % |
| burst | 58 % / **146 %** / 180 % | 12 % / **21 %** / 116 % | 96 % / **190 %** / 467 % | 3 % / **9 %** / 88 % |

- **Neon compute binds first and costs no money: the database stops** until the next month. It counts
  time awake, so a few queries spread over the day cost more than a burst: the burst month asks no more
  than the normal one.
- **CDN requests** pass one million in every central month, mostly through crawlers. With the Flat
  Rate CDN on, a cycle over the limit moves the team to the next tier ($20 a month) from the next
  cycle; Vercel says occasional spikes do not. With it off, the central months would cost $12, $55 and $19
  on demand. Whether it is on is visible only in the dashboard.

## What moves the result

One assumption at a time, the others central. € a day, normal month (central €0.070):

| Assumption | Range | € a day |
|---|---|--:|
| visitors | half to double | 0.054 to 0.102 |
| cost of a run against the December mix | 1 to 5.4 | 0.025 to 0.070 |
| releases a week, and the deployments they keep | 1 to 11.2 | 0.068 to 0.102 |
| crawler requests | half to three times | 0.065 to 0.089 |
| crawler requests that run a function | 0 to 4 % | 0.060 to 0.080 |
| Deployment Storage, known only within bounds | none to high | 0.064 to 0.076 |
| dollars per euro | 1.2 to 1.0 | 0.062 to 0.074 |

In a crawler-heavy month the crawler comes first: 0.108 to 0.254 by volume, 0.078 to 0.198 by the share
that runs a function. Neon compute in the normal month moves most with crawler volume and with how
the queries spread over the day (115 % to 171 %). Compression and Redis commands per call change
only their own quota.

**If crawler pages were rendered** (the losing table of #441), the crawler-heavy month would run 5.5
million functions for about $98, against 221,399 and $4.39. This compares two models, not two bills.

## When €0.01 a day is possible

Function runs a day that still fit, by what is stored. ×1 is the per-run cost of the December mix;
×5.4 is the one settled day, where most runs started a fresh instance. The normal month needs about 3,300.

| Deployments kept and releases | Standing cost a day | Runs at ×1 | Runs at ×5.4 |
|---|--:|--:|--:|
| 48, 11.2 a week (December) | €0.033 to €0.062 | none | none |
| 21, 2 a week (platform minimum) | €0.009 to €0.021 | 0 to 392 | 0 to 73 |
| 21, no release | €0.005 to €0.017 | 0 to 1,638 | 0 to 303 |
| 3, 1 a week | €0.003 to €0.004 | 1,816 to 2,417 | 336 to 448 |
| 3, no release | €0.001 to €0.002 | 2,466 to 3,039 | 457 to 563 |
| files only, 21, no release | €0.000 to €0.012 | 0 to 3,273 | 0 to 606 |

The span is the unknown price of Deployment Storage: at its middle bound, 21 kept deployments with
functions already cost more than €0.01. So all of these have to hold at once:

1. About three deployments kept, which means deleting the others by hand (an owner decision), or proof
   that Deployment Storage is close to free.
2. At most one release a week: one release costs $0.014 to build.
3. Fewer than about 450 function runs a day, or about 2,000 if a run costs what the December mix did.
   The daily model already has 783 with no visitor at all: probes, the keep-alive and scheduled jobs.

## Assumptions

`assumptions.json` carries the version, every range and its reason; unit prices, per-run averages,
retention and build minutes come from `../daily-rates.json`. To revise one, change the file and its version, and
run again.

- The per-run cost comes from one settled day before sign-in code loaded lazily (#377). It is the
  largest open number on the traffic side; the settled read planned in #307 can replace it.
- The central 5.4 is applied to all months. Busy days reuse instances, so the burst and the crawler
  month are probably cheaper per run than shown.
- Visitor counts are synthetic. The database hours follow from them and have not been compared with
  a production month; idle time is modeled as queries arriving at random within the visiting hours.
- Compression (25 % of the raw bytes) and Redis commands per call (1) are assumed.
- The euro rate is rounded and was read through a page summary.
- Not modeled: database storage and transfer, AI providers, object storage, mail, VAT and other
  projects of the team that share the credit and the CDN tier.

## How it was checked

- Ten tests with round prices and small workloads whose results are worked out by hand: days, crawler
  growth, database hours, each part of a bill, and the runs a cent buys.
- Two runs on one build gave the same output. The daily figures come from the engine `cost:daily` already uses.

## Sources

Read on 25 December 2026: [Vercel Pro](https://vercel.com/docs/plans/pro-plan),
[Flat Rate CDN](https://vercel.com/docs/pricing/flat-rate-cdn),
[Frankfurt prices](https://vercel.com/docs/pricing/regional-pricing/fra1),
[Neon](https://neon.com/pricing), [Upstash Redis](https://upstash.com/pricing/redis.md).
