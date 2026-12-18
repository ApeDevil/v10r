---
draft: true
---

# Payments: design and risk review

The design for a reusable one-time payment in Velociraptor, proven with a voluntary EUR
contribution: first against a local simulator, then against Stripe-hosted Checkout in an isolated
Stripe Sandbox. Written 2026-12-14 for PAY-01 (#266) of program #265. It is a design only:
nothing here was built, no Stripe account or key was created or read, and nothing touched
production.

What this page decides, and what it leaves to the owner, is in §13 and §14. Revised 2026-12-18:
the simulator is retired and the sandbox runs on an isolated nonproduction deployment with its own
Postgres database; [stripe-sandbox.md](./stripe-sandbox.md) supersedes §5 layer 2, §7 and §14. The pieces that build
it are #267 to #270 (§12).

## 1. Scope

| In | Out (program #265) |
|---|---|
| One-time voluntary contribution in EUR, integer cents, €10 as the reference amount | Live contributions, live keys, real money, payouts, real refunds |
| A provider-independent core, a local simulator, a Stripe Sandbox adapter | Tax receipts, subscriptions, usage billing, other providers |
| Hosted Checkout (Stripe's page takes the card; v10r never sees card data) | Downstream integrations (Densho, Dispersal), only designed for here |
| Exactly-once recording under repeated, delayed and out-of-order notifications | Production database, deployment, deployment configuration, release |

Any live work needs a separate decision by the owner. Nothing in this design is a switch to it.

## 2. What already exists to reuse

Nothing in the repository handles payments today. These records and modules already carry most of
the hard parts; the payment pieces build on them instead of inventing new ones.

| Need | Reuse | Where |
|---|---|---|
| Business logic outside the framework, thin adapters | the four architecture invariants | `docs/codebase-organization.md`, `src/lib/architecture.gate.test.ts` |
| Exactly one caller wins a state change | `durable-step-execution`: conditional `UPDATE … WHERE status = <from>`, receipts written with the effect, database clock for time | [integrity/execution.md](../integrity/execution.md#durable-step-execution) |
| A persistent atomic claim on an external effect, never retried once possibly sent | external operations (`claimExternalOperation`, dispatch marker) | `src/lib/server/external-operations/` |
| Inbound third-party webhook shape: rate limit before the secret check, constant-time compare, 503 when unconfigured | the Telegram webhook | `src/routes/api/webhooks/telegram/+server.ts` |
| Webhooks exempt from the CSRF origin check (they carry a signature instead) | `/api/webhooks/` prefix | `src/lib/server/security/csrf.ts` |
| Bounded requests per caller | `createLimiter`, entitlement allowances | [abuse/rate-limits.md](../abuse/rate-limits.md), [abuse/resource-entitlement.md](../abuse/resource-entitlement.md) |
| An outbound call with a timeout and no blind retry | `resilience-policy` | `src/lib/server/resilience/` |
| Off-by-default surface with one runtime switch | `EXPERIENCES_SURFACE`, `BOT_DETECTION_MODE` + `assertProductionConfig` | `src/env.ts`, [abuse/captcha.md](../abuse/captcha.md) |
| Database tests without a database | PGlite datadir snapshot per file (`*.pglite.test.ts`) | [testing/strategy.md](../testing/strategy.md) |
| The cost questions every run-time change answers | `cost-efficient-design` | [cost-efficient-design.md](../../foundation/cost-efficient-design.md) |

## 3. Delivery automation and the promotion risk

How code reaches production here, from [shipping.md](../../stack/ops/shipping.md) and `vercel.json`:

- A push or squash to `main` builds nothing: `vercel.json` sets `git.deploymentEnabled: false`, and
  its `ignoreCommand` skips every Git build while `.github/deploy-prebuilt` exists. No preview
  deployment is built from a branch either.
- Production changes only when the owner runs `vr dp` on maki. It deploys **everything on `main`**.

So merging a payment pull request does not deploy it, but the **next** `vr dp`, run for any other
reason, would put that code on v10r.dev. The program forbids promotion that could deploy, and
nobody can be expected to remember that `main` carries a dormant payment surface. The design
therefore does not rely on "nobody deploys": the code must be inert in production even when it is
deployed. Section 5 lists the layers. With them, a `vr dp` ships routes that answer 404 and code
that never reaches Stripe.

Nothing in the delivery automation has to change for this, and nothing under `.github/`,
`vercel.json` or `scripts/ship/` is touched by any piece.

## 4. Data flow

Two providers sit behind one core. The browser never chooses which, and never decides the amount
or the outcome.

```
Browser (development only)
  │ POST /api/payments/contributions  {amount_cents: 1000}        (form, CSRF-checked, rate-limited)
  ▼
Adapter (+server.ts)  ── gate: surface enabled? environment allowed? ──▶ 404 when not
  ▼
#lib/server/payments  (core, framework-free, no Stripe import)
  │ validate amount (integer cents, EUR, within bounds) → create attempt row (status: open)
  │ provider.startCheckout(attempt) ───────────────────────────────┐
  ▼                                                                 │
  ├─ simulator provider: returns a local result page URL            │  no network
  └─ Stripe Sandbox provider: creates a Checkout Session            │  api.stripe.com, sk_test_/rk_test_ only
       (amount, currency, client_reference_id = attempt id,         │
        metadata.attempt_id, idempotency key = attempt id)          │
  ◀── redirect URL; attempt stores provider session id ─────────────┘
  ▼
Browser → Stripe-hosted Checkout (card entry happens at Stripe) → success_url / cancel_url
  │ the return page only READS the attempt's status; it never credits
  ▼
Stripe ── POST /api/webhooks/stripe (signed event) ──▶ adapter
  │ rate limit → verify signature on the raw body → reject livemode=true → parse event
  ▼
core.recordProviderEvent(event)
  │ 1. insert event id into processed-event table (unique) — duplicate → 200, nothing else
  │ 2. load attempt by provider session id; check amount, currency, attempt id, paid status
  │ 3. conditional transition open → paid (or → failed / expired) in the same transaction,
  │    writing the credit row (unique per attempt)
  ▼
200 to Stripe (fast; no slow work after the transaction)
```

The simulator follows the same path: its "result page" posts a synthetic event, built by the same
types, into `core.recordProviderEvent` through a development-only route. That is what makes the
local showcase (#268) a real test of the core, not a separate demo.

### Attempt lifecycle

```
open ──(paid event, all checks pass)──▶ paid          terminal; carries exactly one credit
open ──(async_payment_failed)─────────▶ failed        terminal
open ──(expired event / local expiry)─▶ expired       terminal
open ──(completed, payment_status=unpaid)─▶ processing ──(async_payment_succeeded)──▶ paid
                                                       ──(async_payment_failed)─────▶ failed
```

- Every transition is a conditional update from the expected status. A second caller gets zero
  rows and does nothing.
- A terminal status never changes. A late `expired` after `paid` is recorded as an event and
  ignored for the attempt.
- A retry by the visitor is a **new attempt** with a new id, never a reopened one. The old attempt
  expires on its own (Checkout Sessions expire; the simulator expires locally).
- An attempt is bound to its amount at creation. The event must carry the same amount and
  currency, or it is refused and logged as a mismatch; the attempt stays as it was.

## 5. Sandbox isolation: fail closed in five layers

Each layer alone stops a live charge. All five are required, and each has a test in the piece that
builds it.

| # | Layer | Rule | Built in |
|---|---|---|---|
| 1 | Surface switch | `PAYMENTS_SURFACE` unset or anything but `sandbox` or `simulator` → every payment route answers 404 and no provider is constructed. There is no `live` value. | #267 (core), #268 |
| 2 | Environment | The routes refuse when `VERCEL_ENV` is `production` or `preview`, or `VERCEL` is set at all: the sandbox runs only on a developer machine. | #268 |
| 3 | Key allowlist | The Stripe adapter accepts a secret key only if it starts with `sk_test_` or `rk_test_`; anything else, including every `*_live_` key and an empty value, refuses at construction. An allowlist, not a denylist. | #269 |
| 4 | Event mode | An event with `livemode: true`, and a retrieved Checkout Session with `livemode: true`, is refused before any write. | #269 |
| 5 | Credentials placement | Stripe keys live only in the developer's local `.env`, never in the Vercel project's environment, never in the repository, issue or log. `src/env.ts` declares them; nothing reads them in the browser. | owner (§14) |

Consequences of layers 1 and 2: if a `vr dp` ships this code, production has no
`PAYMENTS_SURFACE` and runs on Vercel, so the routes are 404 twice over; the webhook route never
verifies, never writes. The production database is never touched by the payment domain (§7).

`src/lib/server/payments/` imports no Stripe module. The Stripe adapter is the only file that
imports `stripe`, and it is loaded by a dynamic import behind layers 1 to 3, so the production
bundle path that runs never loads it. An architecture gate in #267 holds this.

## 6. Trust boundaries

| Boundary | What crosses | Trusted? | Control |
|---|---|---|---|
| Browser → v10r | intent to contribute, an amount | no | server validates integer cents, EUR only, bounds (§8); the browser never names a status, a provider or a session id that v10r did not issue |
| Return from Checkout (`success_url`) | a redirect with the session id in the query | **no**: anyone can type it | the page reads the attempt's stored status only; it never credits. Program rule: "never credit a redirect" |
| Stripe → webhook | a signed event | only after verification | rate limit first, `Stripe-Signature` verified on the raw body with the endpoint secret (`whsec_`), library default 5-minute tolerance (never 0), `livemode` false, event id deduplicated |
| v10r → Stripe API | create session, retrieve session | v10r is the caller | sandbox key only (layer 3), timeout, Stripe idempotency key = attempt id, no blind retry of a create |
| Event payload → ledger | amount, currency, status, session id | no, even when signed | cross-checked against the stored attempt: same session id, same attempt id (`client_reference_id`), same amount and currency, paid status. Signed means "from Stripe", not "matches what v10r asked for" |
| Stripe CLI (`stripe listen`) → localhost | forwarded events and its own `whsec_` | the developer's own session | the CLI's secret is used only locally; it differs from any dashboard endpoint secret |
| Simulator → core | synthetic events | development only | its route exists only behind layers 1 and 2 with `PAYMENTS_SURFACE=simulator`; synthetic events carry a provider tag the Stripe path refuses |

## 7. Persistence and the production database

The payment domain needs two durable facts: attempts (with their status and the credit), and the
provider event ids already processed. Exactly-once needs a unique constraint and a conditional
update, so it needs a database, not a cache.

The risk: the app has one connection string, `NEON_DATABASE_URL_PROD`, and a developer's local
`.env` may point it at the production Neon branch ([postgres.md](../../stack/data/postgres.md)).
Writing sandbox payments through it would put development data into the production database,
which the program forbids. Adding a table there would also be a production schema change.

**Design.** The core defines a persistence port (`PaymentStore`: create attempt, transition,
record event, read attempt). Two implementations:

- **PGlite, local file** for the showcase and the Stripe Sandbox walkthrough: an in-process
  Postgres in a git-ignored folder, no network, no paid service, deleted by the teardown step. The
  same SQL as Postgres, so the unique index and conditional update behave as they would in Neon.
- **PGlite in tests**, using the existing `*.pglite.test.ts` lane.

No Neon table is created in this program. Moving the ledger into Neon is part of any later live
decision. This keeps the schema for payments in the payments domain for now. If the owner prefers
the schema under `src/lib/server/db/schema/` (the repository's usual home), that is a protected
path and the pull request that adds it needs his `authorized` label (decision D2, §13).

Retention: synthetic data only; attempts and event ids are deleted by the teardown command, and
the store keeps no name, e-mail or address (Checkout collects what Stripe needs on Stripe's page;
v10r stores only Stripe's session id, the amount, the currency and the status).

## 8. Cost controls

The seven questions of [cost-efficient-design.md](../../foundation/cost-efficient-design.md#the-seven-questions-in-order),
for the run-time work this adds.

| Question | Answer |
|---|---|
| Elimination | In production nothing runs: the routes are 404 before any work (§5). No page is added to the public static site; the showcase page is development-only and not prerendered. |
| Reuse | Stripe hosts the payment page; v10r renders no card form. The return page reads one row. |
| Placement | Card entry, 3-D Secure and receipts stay at Stripe. Validation and recording stay on the server, the only place that can be trusted. |
| Reduction | One insert per attempt, one Stripe call per attempt, one transaction per event. No polling: status changes arrive as events. |
| Containment | Amount bounds: minimum €1 (100 cents), maximum €100 (10,000 cents), EUR only. Rate limits: attempt creation 5 per minute and 20 per hour per client, the webhook 120 per minute per IP like Telegram's. Request body cap 64 KB on the webhook. Stripe call timeout 10 s. At most one open attempt per browser session. |
| Degradation | Stripe unreachable → the attempt is marked failed to start and the visitor sees "try again later"; nothing is credited. Upstash down → the rate limiter's local fallback (never refuse everyone). Store unavailable → 503; Stripe retries the event later. |
| Verification | Gates in each piece: a test that a production-like environment answers 404; a test that a `*_live_` key refuses construction; a test that no module outside the Stripe adapter imports `stripe`; a test that a duplicated event credits once. |

Money spent: none. Stripe Sandboxes are free and do not move money; the program runs on no paid
infrastructure.

## 9. Exactly-once recording

Stripe's own guidance: the fulfillment function "might be called multiple times, possibly
concurrently, for the same Checkout Session" and must run "only once per payment"; events may
arrive more than once and in any order, and `created` must not be used to order them.

The design meets that with two database constraints, not with application locks:

1. **Processed events.** A table keyed by the provider event id (`evt_…`), insert-or-nothing in the
   transaction that applies the event. A repeated delivery finds the key and stops.
2. **One credit per attempt.** The transition `open|processing → paid` is a conditional update,
   and the credit row has a unique key on the attempt id. Two *different* events for the same
   payment (`checkout.session.completed` with `paid`, then `checkout.session.async_payment_succeeded`;
   or two event objects for one change, which Stripe says can happen) both reach this step; the
   second finds the attempt already `paid` and writes nothing.

Order independence: the core decides from the event type and the session's `payment_status`, never
from arrival order. A `failed` arriving after `paid` changes nothing (terminal). A `paid` arriving
for an attempt already `expired` locally is recorded as a **conflict** for the owner to look at,
never silently credited or dropped: in the sandbox this means Stripe accepted a payment v10r
thought had expired, which the walkthrough must surface.

Verification of the event content: for `checkout.session.*` events the adapter uses the session
in the event payload and, in the sandbox, may retrieve it again with the sandbox key to confirm
`payment_status`, `amount_total`, `currency` and `client_reference_id`. The retrieve is a read,
safe to repeat.

The webhook answers 2xx once the transaction commits, and 4xx only for a bad signature, a live
event or a malformed body. A mismatch (wrong amount or currency) is answered 200 and recorded, so
Stripe does not retry something that will never pass.

## 10. Failure cases

| Case | Expected behaviour | Proven by |
|---|---|---|
| €10 paid with `4242 4242 4242 4242` | one attempt `paid`, one credit | #269 sandbox, #270 |
| Generic decline `4000 0000 0000 0002` | Checkout shows the decline; the attempt stays `open` until it expires; no credit | #268 simulated, #270 sandbox |
| Visitor cancels on Checkout | return to `cancel_url`; attempt `open` → `expired` later; no credit | #268, #270 |
| Visitor retries after a decline or cancel | a new attempt; the old one never credits | #267, #268 |
| The same event delivered twice | second delivery: 200, no change | #267 fixture, #270 (`stripe events resend`) |
| Two events for one payment (`completed` + `async_payment_succeeded`) | one credit | #267, #270 |
| Events out of order (`async_payment_succeeded` before `completed`) | one credit, final status `paid` | #267, #270 |
| Delayed event (after the visitor saw the return page) | return page shows "being confirmed"; status updates when the event lands | #268, #270 |
| Invalid or missing signature | 400, nothing written | #269, #270 |
| Event older than the tolerance (replay) | 400, nothing written | #269 |
| Event with `livemode: true` | refused before any write | #269, #270 |
| Amount or currency differs from the attempt | recorded as a mismatch, no credit | #267, #270 |
| Session id unknown to v10r | recorded, no credit | #267 |
| Visitor opens `success_url` by hand with a made-up or real session id | page shows the stored status; never credits | #268, #269 |
| Live or missing key configured | adapter refuses to construct; routes 503/404 | #269 |
| Production-like environment (`VERCEL`, `VERCEL_ENV=production`) | every route 404 | #268 |
| Webhook handler crashes after commit, before 2xx | Stripe retries; the event id is already processed → 200, no second credit | #267 |
| Webhook handler crashes before commit | nothing written; Stripe retries; applies once | #267 |
| Stripe API timeout on session create | attempt marked failed to start; the visitor may start a new one; the Stripe idempotency key (attempt id) makes a duplicate create return the same session | #269 |

## 11. Data and privacy

- No card data in v10r: Checkout is Stripe-hosted. v10r stores Stripe's session id, amount,
  currency and status, and processed event ids.
- No personal data required for a voluntary contribution in the sandbox. If Checkout collects an
  e-mail, v10r does not store it.
- Logs carry the attempt id and event id, never a key, a signature header or a full payload.
- Synthetic data only; teardown deletes the local store. No retention beyond the developer's
  machine. GDPR notes stay as they are ([gdpr.md](../../stack/capabilities/gdpr.md)); a live
  decision would revisit the privacy page.

## 12. Pieces

| Piece | Builds | Protected paths | Evidence kind |
|---|---|---|---|
| #267 PAY-02 core | `#lib/server/payments/`: amount validation, attempt lifecycle, `PaymentProvider` and `PaymentStore` ports, event recording, PGlite store; architecture gate (no `stripe` import in the core) | none, unless the owner picks D2 = `db/schema` | unit + PGlite tests |
| #268 PAY-03 showcase | development-only page and simulator provider; layers 1 and 2; success, decline, cancel and retry offline | `src/env.ts` is not protected; `src/lib/server/security/*` must not be needed | tests + a browser run with no outbound request |
| #269 PAY-04 Stripe adapter | `stripe` dependency, Checkout Session create, webhook route `/api/webhooks/stripe`, layers 3 and 4, fixtures signed with a test secret | none expected | fixtures (simulation). Sandbox evidence only if the owner runs it (§14) |
| #270 PAY-05 failure tests + walkthrough | the §10 table as tests; owner walkthrough and teardown; a results file that keeps **fixture** results and **Stripe Sandbox** results in separate columns | none | fixtures by Claude; sandbox column filled by the owner, or "pending" |

The cloud session cannot reach `api.stripe.com` (not on its network allowlist) and holds no
credentials, so every piece's evidence from Claude is fixture or simulator evidence. Sandbox
evidence comes from the owner's run on maki and is labelled as such.

Placement follows the repository: the core in `src/lib/server/payments/` (framework-free), routes
as thin adapters, the showcase under `/showcases/` declared `prerender = false` and listed in
`DYNAMIC_PUBLIC_ROUTES` (or, preferably, kept out of the public route tree by D3). Names follow
[naming.md](../../naming.md): "ledger" and "settlement" are already spoken for there, so the
proposal is `PaymentAttempt`, `PaymentProvider`, `PaymentStore`, `ProviderEvent` and
`ContributionCredit`. #267 adds the settled names to `naming.md`.

## 13. Decisions

Recommended defaults; each piece proceeds on the default unless the owner says otherwise.

| # | Decision | Default |
|---|---|---|
| D1 | Amount bounds for the voluntary contribution | €1 to €100, EUR only, €10 preset |
| D2 | Where the payment tables live | PGlite store in the payments domain; no Neon table, no `db/schema` change in this program |
| D3 | Whether the showcase is listed on `/showcases` | not listed: a development-only page outside the public showcase index, so a deployed build has nothing to link or crawl |
| D4 | Restricted key instead of a full secret key | restricted `rk_test_` key with Checkout Sessions write and read only, per Stripe's least-privilege advice; `sk_test_` accepted for the first run |
| D5 | Dependency | official `stripe` Node library (the repository's rule: official maintained implementations by default), pinned, imported only by the adapter |

## 14. Owner steps

Only the owner can do these. The pieces proceed without them and report the sandbox column as
pending until they are done.

1. **Stripe account and sandbox.** Create or pick a Stripe account and create a dedicated sandbox
   named for v10r development (Dashboard → Sandboxes). Do not activate live payments for this.
   Stripe also offers `stripe sandbox create` for an anonymous sandbox without registration; that
   counts as account provisioning, so it is the owner's choice, not Claude's.
2. **Keys, locally only.** Create a restricted sandbox key (D4) and put it in maki's local `.env`
   as `STRIPE_SECRET_KEY`. Never in Vercel's project environment, the repository, an issue or a
   chat. Keep `PAYMENTS_SURFACE` unset everywhere except that local `.env`.
3. **Stripe CLI on maki.** Install it in the `v10r` container, `stripe login` into the sandbox,
   then `stripe listen --forward-to localhost:5173/api/webhooks/stripe`; put the printed
   `whsec_…` into the local `.env` as `STRIPE_WEBHOOK_SECRET` for that session.
4. **Run the walkthrough** that #270 writes, record the sandbox column, and run its teardown
   (delete the local store, stop `stripe listen`, revoke the restricted key if no longer needed).
5. **Before any `vr dp`** while payment code is on `main`: nothing to do. The production
   environment has no `PAYMENTS_SURFACE` and runs on Vercel, so the routes are 404. If any Stripe
   variable ever appears in the Vercel project's environment, remove it; that is outside this
   program.

## 15. Safety blockers

| Concern | Status |
|---|---|
| A later `vr dp` promotes payment code to production | **resolved by design**: layers 1, 2 and 5 make it inert; gates in #268 and #269 prove the 404 |
| Live key or live event reaching the code | **resolved by design**: layers 3 and 4, allowlist not denylist |
| Sandbox data written to the production database | **resolved by design**: no Neon table; PGlite local store (D2) |
| Crediting on a redirect | **resolved by design**: the return page only reads |
| No sandbox credentials in the cloud | **not a blocker**: fixtures prove the logic; sandbox evidence is the owner's run, reported as pending until then |
| Protected-path changes | none expected; D2 = `db/schema` would make #267 need the `authorized` label |

No unresolved safety blocker remains for the pieces to start.

## 16. Stripe guidance used

Read on 2026-12-14. Stripe changes its documentation; a piece that depends on a detail checks it
again.

- [Sandboxes](https://docs.stripe.com/sandboxes): a sandbox is an isolated test environment whose
  payments are not processed by card networks; use general sandboxes, not the legacy test-mode
  sandbox, for new integrations; separate sandboxes for local development and CI.
- [Fulfill orders](https://docs.stripe.com/checkout/fulfillment): handle
  `checkout.session.completed` and `checkout.session.async_payment_succeeded` (optionally
  `…async_payment_failed`); check `payment_status`; fulfil once per payment though called many
  times, possibly concurrently; never rely on the landing page alone.
- [Webhooks](https://docs.stripe.com/webhooks): verify `Stripe-Signature` on the raw body;
  `whsec_` secret per endpoint and per mode; default 5-minute tolerance, never 0; duplicates and
  any order are possible, deduplicate by event id; sandbox deliveries retry three times over a few
  hours, live for up to three days; answer 2xx quickly; `stripe listen --forward-to` for local
  testing.
- [API keys](https://docs.stripe.com/keys): sandbox keys start `pk_test_` and `sk_test_`, live
  keys `pk_live_`, `sk_live_`, `rk_live_`; restricted keys start `rk_`; keep keys out of version
  control.
- [Testing](https://docs.stripe.com/testing): `4242 4242 4242 4242` succeeds,
  `4000 0000 0000 0002` is a generic decline; do not load-test in a testing environment.

## 17. Later reuse (Densho, Dispersal)

Designed for, not built: the core takes the purpose of a payment as data (a contribution here), so
another project adds its own purpose and its own credit consumer without touching the provider
adapter. The ports (`PaymentProvider`, `PaymentStore`) are where another project plugs in its
database. Each project gets its own Stripe sandbox and its own endpoint secret; nothing is shared
across projects. A pattern record in the registry follows only after #270 has evidence, not before.
