# Resource Entitlement

Who may spend which of the site's scarce resources, and how much. One table decides it for
every operation the [RPA-01 census](../analytics/cost-attribution-census.md) (§4) found to cost
an origin run and to depend on who is asking. One function, `admitOperation`, enforces it.

Code: [`src/lib/server/entitlement/`](../../../src/lib/server/entitlement/).
`resource-allowances.ts` holds the table, `caller.ts` decides the caller's class, and
`admission.ts` holds the seam.

Status: **deployed** for the model-inference showcase (`/showcases/cycle/ai`), on the production
domain since 12 December. For the other rows, the table records bounds that existing mechanisms
already enforce, and names the file that enforces each one. The per-account render budget and the
shared in-flight limit (#205) and resource pressure (#206) are tested on `main`, not deployed.
How these layers fit together, from the request to the provider:
[Resource-adaptive operation](../../foundation/cost-efficient-design.md#resource-adaptive-operation).

---

## Four separate questions

| Question | Answered by | Never answered by |
|---|---|---|
| **Identity**: who is this? | a server-validated session (`locals.user` and `locals.session` naming the same account) | a cookie's shape, a header, a client claim, or a user agent alone |
| **Entitlement**: what may this caller spend? | the caller's class in `RESOURCE_ALLOWANCES` | analytics consent, payment, or an account's age |
| **Consent**: may we measure this visit? | the analytics consent tier (`locals.consentTier`) | entitlement. The entitlement domain never reads consent, and a test fails if its source mentions it |
| **Cost**: what does the operation spend? | the census (§3–§4) and the bounds in the table | guesses. Every number in the table is a constant that some enforcing code already uses |

These answers do not depend on each other. Declining analytics never removes an allowance. An
account never counts as consent. Signing in never counts as proof that the caller is human.

## Caller classes

| Class | Who | How it is resolved |
|---|---|---|
| `public` | a person, or a user-driven agent (ChatGPT-User, Claude-User), with no account | the fallback. Anything short of a validated session lands here, never on an error |
| `crawler` | an automated client that identifies itself (search, training, SEO, scanner, HTTP library) and has no account | `isBot` matches, and `classifyBot` does not name it `ai_agent` |
| `registered` | a validated session | `user`, plus a `session` whose `userId` is that user |
| `entitled` | **an extension point; no request reaches it today** | nothing resolves to it. A later owner decision can tie it to a server-validated grant. It is noncommercial, and the table gives it exactly what `registered` gets (enforced by a test) |
| `suspended` | a banned account that still holds a session | `user.banned` on a validated session. Auth already revokes such sessions, so a banned account normally arrives as `public` and loses its account allowance |

An **invalid identity** gets the `public` allowance and nothing more. That covers a forged or
expired cookie, a user with no session, and a session that names another user. Basic public
access stays as it is.

## The allocation

`open` means no bound in this table applies; the CDN serves the request. `bounded` means
admitted under the listed bounds. `refused` means not admitted, for the reason given.

| Operation (census row) | crawler | public | registered = entitled | suspended |
|---|---|---|---|---|
| `public-reading`: pages, Markdown and documents served as files | open | open | open | open |
| `public-render`: one of the `DYNAMIC_PUBLIC_ROUTES` | dynamic render budget (60/min per instance and route) | dynamic render budget | the same budget again for each account (60/min per instance, route and account) | dynamic render budget, with the visitors without an account |
| `model-inference-showcase`: `/showcases/cycle/ai`, an embedding plus a model call | **refused** (`crawler`) | 5/min per address, then 60/h for all public callers together, then the shared `anonymous` daily token budget and the site cap | 5/min per address, then the account's daily token budget and the site cap | refused |
| `assistant-conversation`: `/api/ai/chatbot`, `deskbot` | refused | refused (`account_required`; unchanged) | 20/min per account, daily token budget, site cap | refused |
| `personal-render`: personal content, census C5 | refused (`account_required`) | refused (`account_required`) | open | refused |

The seam runs only the request bounds it owns: the two showcase limiters, which keep their
earlier Redis keys `rl:cycle-ai` and `rl:cycle-ai:anonymous`. Every other bound is enforced
where it was before. That is the render budget hook, `guardAiRequest`, and `reserveTokens`,
each named in the bound's `enforcedBy`. A test fails if a named file disappears.

### Why each row is what it is

- **Reading stays open to everyone, crawlers included.** Public knowledge, documentation, SEO
  and agent Markdown are what the site is for. Delivering them as files already costs no
  function run (census §4, row 1). No entitlement may close them.
- **Dynamic renders keep their current bound, and accounts get one.** The census finds the Atlas
  renders for phones are the cost (C1), and the fix there is a file (#166), not a quota. Until
  #205 a signed-in reader was not counted at all, so one free account could render the dynamic
  pages without end. Now each account gets the visitors' budget again, counted apart
  (`render-budget.ts`): per instance, no Redis command, at most N budgets on N instances.
- **Model inference is the scarce resource.** It is paid in free-tier provider quota, and the
  census marks it "#165 to review". People without an account keep their existing allowance;
  this piece removes no human access. The new rule is the crawler refusal. A self-declared
  crawler gains no content by running the model: the page, its explanation and its trace stay
  readable. Its runs would only spend the pool that people without an account share.
  User-driven agents count as `public`, so an agent acting for a person can still try the
  showcase.
- **Accounts get their own pool, not a bigger one.** A registered caller is charged to its own
  daily budget instead of the shared one, so a crawl cannot exhaust it. The numbers are the
  ones that already applied. No quota was raised.
- **Personal rendering is what an account is entitled to on public pages (C5).** It covers
  only content that is personal. Everything else is the same file for everyone. An account
  stays attributable and can be banned, which is the bound on it. Since #203 a signed-in reader
  gets the public page's file like anyone; the personal part is one private, never-stored
  request per document (`GET /api/account/shell`: who is signed in, the admin entry,
  announcements) and, on the style showcase, the reader's own palettes
  (`GET /api/style/palettes`). No file holds account data.

## Deny and limit behaviour

`admitOperation` walks the bounds in table order and stops at the first refusal. A refused
address therefore never spends a slot of the shared public pool. Outcomes:

| Admission | Showcase answer |
|---|---|
| `{ admitted: true, budgetId }` | runs. Tokens are charged to `budgetId` (the account, or `anonymous`) |
| `exhausted` with `retryAfterMs` | 429, "Too many runs" |
| `crawler`, `account_required`, `suspended` | 403, a sentence saying what would admit it |

## Bounds when Redis is unavailable (census C9)

The limiters fall back to a count kept in each instance's memory (`createLimiter`, `onError:
'local'`). With N instances running:

- per address: at most 5 × N runs per minute;
- all public callers together: at most 60 × N runs per hour.

The token budgets are what actually holds. Showcase admissions are optional work, and
`reserveTokens` refuses optional work while the shared budget cannot be read. So during an
outage the showcase spends **zero** provider tokens, whatever the request counts allow. Required
work (assistant steps) is bounded by `OUTAGE_INSTANCE_TOKEN_CAP` × N
([ai-budget.md](./ai-budget.md)).

## Shared in-flight limits

Work that holds a function for long is bounded by how much runs at once. `createSharedInFlightLimit`
(`http/shared-in-flight-limit.ts`) keeps that count for every instance in one Redis sorted set:
one script drops expired leases, sums the weights held and adds the new lease only within the
capacity. A lease is released on leave or expires at `holdMs`; leaving twice changes nothing.
When Redis cannot be read it refuses, never counting per instance. One `EVAL` to enter, one
`ZREM` to leave. Used by the External Service Lab's wake check: 12 at once, what the site-wide
wake rate can hold; while Redis is unreadable, wake checks are refused and ordinary checks run.

## Resource pressure and criticality

`resource-pressure.ts` reads today's site AI spend against `SITE_DAILY_TOKEN_CAP` on demand,
at most once per instance per 30 s: `normal`, `constrained` from 70 % (left below 60 %),
`critical` from 90 % (left below 85 %), `unknown` when the count cannot be read (held 30 s,
doubling to 5 min, jittered). `OPERATION_CRITICALITY`: reading and rendering are `essential`
and never read pressure, chat is `required` (hard caps and outage allowance only), the
showcase is `optional`. Optional work stays live when normal, for accounts when constrained,
and is answered prepared (no model, no stored run) when critical or unknown. Auth, security,
abuse, privacy and audit never import it (a test). The hard caps stay the limit; pressure only
withholds work before them and pauses nothing at the provider.

## Resource reserve

`#lib/server/reserve/` (#286) reads how much of a metered allowance is left until its reset:
`normal`, `economy`, `restricted`, `essential`, `exhausted`. A reading (used, limit, period, reset)
is projected to the reset at the faster of the period average and the last hour's rate. A level is
entered at once and left one step per hold, only when the projection, at the rate last seen one
level down, is a margin below; this stops less work at a level from lowering it. A refusal or a
used-up allowance is `exhausted`; a reading older than its window, or from a past period, no longer
counts and the level moves toward the policy's unknown level. Evaluation is synchronous on
in-process state: no provider read, no Redis command.

| Level | Upstash commands: analytics buffer writes per instance | Never changes |
|---|---|---|
| normal | every 30 s | reading, rendering, auth, limiters, abuse and privacy controls, the cache |
| economy | every 2 min | the same |
| restricted | every 8 min | the same |
| essential, exhausted | none; held units dropped and counted as `reserve` | the same |

**Off by default.** `REDIS_COMMAND_RESERVE.enabled` is false and its thresholds (economy at 80 %
projected, restricted at 100 %, essential at 125 %; margin 10 %, hold 15 min, rate memory 7 days)
are illustrative, unapproved. Turning it on, choosing thresholds, the unknown level, and any
reading source are separate owner decisions. With it on and no reading source, only the guard's
quota refusal (`redisRefusal()`) moves the level. Limits: each instance keeps its own level and
learns a refusal only from its own commands; a new instance starts at the unknown level; longer
spacing loses more held units when an instance ends; the analytics flush job is not spaced.

## Latency and cost

- `resolveCaller` does no I/O. It reads two `locals` fields and runs one user-agent match:
  0.3 µs for a browser and 0.6 µs for a crawler (measured, 200,000 iterations, cloud
  container).
- The seam makes no more limiter round trips than the code it replaced: two for a `public`
  run, one for a `registered` run, and none for a refused class. A crawler's run now costs no
  Redis request at all, which matters while the free Upstash quota is spent (census §4).
- The seam adds no database read. Grants are not loaded, because no class depends on them
  today.

## Adding an operation

1. Find its census row, or measure it first. An operation without cost evidence gets no row.
2. Add it to `ResourceOperation` and give it an allowance for every class and a criticality (tests check both).
   Reuse the constants the enforcing code uses; never retype a number.
3. Call `resolveCaller` and then `admitOperation` in the adapter, and charge any metered work
   to `admission.budgetId`.
4. Ask the owner before you refuse a class that has access today, other than crawlers on
   paid compute. Ask the same before you raise any bound.
