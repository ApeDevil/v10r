---
draft: true
---

# Stripe Sandbox: hosted Checkout on an owner-only test page

PAY-04 (#269) of program #265, as revised on 2026-12-18: the €10 test contribution runs against
Stripe-hosted Checkout in an isolated Stripe Sandbox, from an owner-only page on a separately
approved nonproduction deployment. The local simulator (#268, PR 273) is retired; its useful
regression cases live on as offline fixtures. No money moves, no live mode exists, and the surface
is off in production.

## What is built

| Part | Where | Does |
|---|---|---|
| Owner-only test page | `src/routes/[[locale=locale]]/admin/payments/+server.ts` (server-rendered HTML, no client script, deny-all CSP) | Shows whether the sandbox is ready (or why not), a €10 button that starts hosted Checkout, the verified result of the owner's own attempt, and a link to the Stripe Sandbox dashboard |
| Webhook | `src/routes/api/webhooks/stripe/+server.ts` | The only unauthenticated provider POST: rate limit, 64 KB body cap, `Stripe-Signature` on the raw body, live events refused, then `recordProviderEvent` |
| Configuration | `#lib/server/payments/stripe-sandbox.ts` | `resolveStripeSandbox`: decides from the environment and the request host whether the surface exists at all |
| Stripe adapter | `#lib/server/payments/stripe.adapter.ts` | The only importer of `stripe` (architecture gate): creates the Checkout Session, reads a signed delivery into a provider-neutral `ProviderEvent` |
| Sandbox store | `#lib/server/payments/stripe-sandbox-store.ts`, `neon-payment-session.ts` | The core's SQL store on its own Postgres database, never the production one |

The public [walkthrough](./walkthrough.md) (#275) is unchanged and stays a browser-only teaching
page.

## Fail closed

The surface exists on exactly one deployment: the approved Vercel custom environment of a dedicated
sandbox project, at its one configured origin. Everywhere else the page and the webhook answer 404 before they read a body, open
a database or call Stripe. On that deployment, a missing or wrong setting keeps the page up for the
owner with the reason, and the webhook still answers 404. The first rule that fails names the reason.

| Reason | Rule | Answer |
|---|---|---|
| `switched_off` | `PAYMENTS_SURFACE` is exactly `stripe-sandbox`. There is no `live` value. | 404 |
| `production` | `VERCEL_ENV` and `VERCEL_TARGET_ENV` are not `production`; the request host is not `v10r.dev`, `www.v10r.dev` or `VERCEL_PROJECT_PRODUCTION_URL`. | 404 |
| `deployment_not_approved` | `VERCEL_ENV` is set and is not `development`; `PAYMENTS_SANDBOX_DEPLOYMENT` names a custom environment (lowercase slug, never `production`, `preview` or `development`); `VERCEL_TARGET_ENV` equals it. A plain preview, a local run and an unknown platform are refused. | 404 |
| `project_not_dedicated` | `VERCEL_PROJECT_PRODUCTION_URL` is set and is not `v10r.dev` or `www.v10r.dev`: the deployment belongs to its own Vercel project, never to the v10r project (see [Webhook reachability](#webhook-reachability)). | 404 |
| `origin_not_approved` | `PAYMENTS_SANDBOX_ORIGIN` is one exact `https://host` origin (no path, slash, user or port other than the scheme's), and not a production host. | 404 |
| `host_mismatch` | The request's origin equals `PAYMENTS_SANDBOX_ORIGIN`. | 404 |
| `key_not_sandbox` | `STRIPE_SANDBOX_SECRET_KEY` starts `sk_test_` or `rk_test_` (allowlist). The adapter checks again before it builds a client. | page |
| `webhook_secret_missing` | `STRIPE_SANDBOX_WEBHOOK_SECRET` is a `whsec_` secret. | page |
| `storage_missing` | `PAYMENTS_SANDBOX_DATABASE_URL`, `PAYMENTS_SANDBOX_NEON_ENDPOINT`, `PAYMENTS_SANDBOX_DATABASE_NAME` and `PAYMENTS_SANDBOX_DATABASE_ROLE` are all set. | page |
| `storage_ambiguous` | The address is one Neon host, direct or `-pooler`, on port 5432 or none, with no `host`, `hostaddr`, `port`, `dbname`, `user` or `service` parameter, at most one `options`, and any `endpoint=` in it equal to the host's; the declared endpoint is an `ep-…` id without `-pooler`. | page |
| `storage_identity_mismatch` | The address's endpoint, database and role equal the declared ones; after connecting, `current_user` and `current_database()` equal them too. | page |
| `storage_not_isolated` | The endpoint and the role differ from those of the deployment's app database (`NEON_DATABASE_URL_PROD`). | page |
| `storage_privileged_role` | After connecting, the role is not a superuser, not a member of `neon_superuser`, and has no `CREATEROLE`, `CREATEDB` or `BYPASSRLS`. | page |

The last two connected checks run in `verifySandboxDatabase` before `preparePaymentStore`: a refused
session creates no schema and writes nothing. The webhook answers 503 then.

Return URLs, the CSRF check on the start form and the webhook address are all bound to
`PAYMENTS_SANDBOX_ORIGIN`, never to the request's `Host`.

This revises layer 2 of the [design review](./design-review.md#5-sandbox-isolation-fail-closed-in-five-layers):
one approved custom environment of a dedicated project is allowed, production stays refused by
platform identity and by host. Layers 3 and 4 are as designed. Layer 5 now means: the Stripe keys,
the sandbox database address and the bypass secret exist only in that dedicated project, never in
the v10r project.

### Why the role cannot reach production

The identity is read from the sandbox's own configuration, not by comparing with production
credentials: the declared endpoint, database and role must match both the address and the live
session. Production cannot be reached with it, for three independent reasons:

1. **Another Postgres.** The sandbox database lives in its own Neon project. Roles belong to a
   project's branch; a role in one project has no login on another project's endpoint.
2. **Another address.** The endpoint id is pinned, so a pooled and a direct address of the same
   endpoint both pass and any other endpoint fails; host, port and endpoint overrides are refused.
3. **No administrator rights.** The role is created in SQL, so it is not in `neon_superuser`
   (Console and API roles are). It can connect to one database and create the `payments` schema in
   it, nothing else. The connected check refuses any role with more.

Then the server, not the browser, decides everything that matters:

- **Owner and attempt access.** `GET` and `POST` call `requireAdmin`; an attempt carries the
  `ownerId` of the admin who started it and `readOwnedAttempt` shows it to nobody else.
- **CSRF.** The start form posts to the same address; the handler refuses any `Origin` other than
  `PAYMENTS_SANDBOX_ORIGIN`, and the production hook checks it again.
- **Amount.** `parseContributionAmount`: integer cents, EUR only, €1 to €100; the page offers €10.
- **Idempotency bound to the amount.** Each render issues a request key; a repeated submit returns
  the same attempt and Checkout Session, the same key with another amount is refused, and the
  Stripe idempotency key is the attempt id.
- **Bounded creation.** At most 10 attempts per owner per hour (`STRIPE_SANDBOX_ATTEMPT_LIMIT`),
  counted inside the insert's transaction under a per-owner advisory lock, so concurrent starts at
  the limit admit exactly one. A refused or failed start still counts, so refusals cannot loop on
  Stripe.
- **Never credit a redirect.** Checkout returns to `/admin/payments?attempt=<id>`, which only reads.
  A credit is written only by a verified event whose session, attempt id, amount, currency and paid
  status match the stored attempt, once per attempt, with the event id deduplicated in the same
  transaction (`recordEvent`). Replays and concurrent deliveries are atomic across requests because
  both rules are database constraints and row locks, not process memory.

## Managed-service reuse

The decision: v10r keeps only what it must own, and reuses Stripe for the rest.

| Need | Reused | Not built |
|---|---|---|
| Card entry, 3-D Secure, declines, receipts | Stripe-hosted Checkout | any card form; no card data reaches v10r |
| Seeing payments, events, refunds-to-be | the Stripe Sandbox dashboard | a custom financial dashboard |
| Replaying or resending an event | the dashboard's event resend, or `stripe events resend` | a simulator or replay service |
| Signature check, API client, retries, timeouts | the official `stripe` Node library (pinned 23.3.0) | hand-written HMAC or HTTP code |
| Exactly-once fulfilment | the existing payment core and two Postgres constraints | a queue, worker or Render service |

What v10r owns: the attempt (amount, owner, status), the processed event ids and the one credit per
attempt.

## The core, reassessed

The #267 core stays. Changes made for this piece:

- `PaymentProviderId` has one value, `stripe-sandbox`: the simulator id and its schema value are gone.
- An attempt has an owner, and `createAttempt` enforces the attempt limit; request keys are unique
  per owner.
- A provider event reports its amount as received (`ReportedAmount`, possibly null or another
  currency), so a malformed amount is refused by the core's decision instead of by a type cast.

Kept as is, though they look like more than this page needs: the `processing` status and the
`checkout_async_payment_*` events (Stripe sends them for delayed methods), and `start_unconfirmed`
(a timeout after Stripe may have created a session; the keyed retry recovers it through the
idempotency key).

## Owner setup on an isolated deployment

Claude provisions nothing and deploys nothing. These are the owner's steps, after the separate
approval of a nonproduction deployment. Nothing in them comes from production: no secret, no
database record, no account.

### Webhook reachability

Stripe sends webhooks as plain POSTs: it cannot sign in to Vercel or set a header. Checked against
Vercel's Deployment Protection docs on 2026-12-19:

- **No path exception for POST.** The only path-based exception is the OPTIONS Allowlist, which
  lets `OPTIONS` requests through for CORS preflight; a `POST` to `/api/webhooks/stripe` is not
  covered.
- **Protection Bypass for Automation is project-wide.** A secret "works on all deployments in the
  project until you revoke it"; it cannot be scoped to an environment, a path or a deployment.
  Webhooks must pass it as `?x-vercel-protection-bypass=…`. A project may hold several secrets.
- **Deployment Protection Exceptions** make a whole *preview* domain public; the docs do not say
  they apply to a custom environment's domain, and they would expose every route on it.
- **Standard Protection** covers all domains except the Production environment's, so a custom
  environment's domain is protected (inferred from the wording; no page names custom environments).

So Stripe cannot reach *only* the webhook on Vercel. The narrowest option within included capacity
is to shrink what the secret can reach to the sandbox alone:

| Option | What a leaked secret opens | Cost | Chosen |
|---|---|---|---|
| Bypass secret of the v10r project | every preview deployment of v10r | none | no: too broad |
| **Dedicated Vercel project `v10r-payments-sandbox`, not connected to Git, with its own bypass secret** | that project's deployments only: a copy of v10r's public pages, the admin page behind sign-in, and the signed webhook | none: Pro has unlimited projects and includes one custom environment per project | **yes** |
| Dedicated project with protection off | nothing to leak, but every route is public on the sandbox domain | none | no: no owner-only layer in front of the app |
| A relay (EventBridge, a separate worker) that forwards with a header | the relay | a new service | no: out of scope (#265) |

The code enforces the choice: `project_not_dedicated` refuses the surface inside the v10r project, so
the v10r project's secret can never be the one Stripe needs. Behind the bypass, the webhook still
refuses anything without a valid `Stripe-Signature`, and the page still requires the admin. What
remains exposed if the secret leaks is function usage on the sandbox deployment, billed to the team:
keep the secret only in the Stripe endpoint, give it the note `stripe-webhook`, rotate it after each
test run, and revoke it at teardown.

### Cost

| Service | What is used | Expected cost | Check |
|---|---|---|---|
| Stripe | A sandbox: test keys, test cards, test webhooks | none; sandboxes move no money | none needed |
| Neon | Two projects on the Free plan: `v10r-sandbox-app` and `v10r-payments-sandbox` (Free, as read on 2026-12-19: 100 projects, 100 CU-hours, 1 GB storage and 5 GB transfer per project a month) | none on Free; over a limit Neon suspends the compute, it does not bill; never add a card or prepaid credits | the limits on Neon's plan page on the day |
| Vercel | A new project `v10r-payments-sandbox` (Pro: unlimited projects) with one custom environment `payments-sandbox` (Pro includes one per project; more cost $50 a month per pack of five) | none: the new project's included custom environment is unused | Vercel's environments page on the day; stop if creating it shows a price |
| Vercel builds | none from Git: the project is not connected to the repository; deploys are prebuilt from maki | none | — |
| Vercel usage | A few function calls per test run, owner only | inside the Pro included usage | the existing spend safeguards stay on |
| Upstash | none: leave the Upstash variables unset; the webhook limiter then lets requests through | none | — |

Stop and ask before any step that shows a price. Never add a payment card for this.

### Steps

1. **Stripe Sandbox.** In the Stripe Dashboard, create a sandbox for v10r development. Do not
   activate live payments. Create a restricted key `rk_test_…` with write access to Checkout
   Sessions only.
2. **Neon, payments storage.** Create a Free project `v10r-payments-sandbox`. In its SQL editor, as
   the project owner, create the database and a role that is not an administrator:

   ```sql
   CREATE DATABASE payments;
   CREATE ROLE payments_sandbox WITH LOGIN PASSWORD '<new random password>';
   REVOKE ALL ON DATABASE payments FROM PUBLIC;
   GRANT CONNECT, CREATE ON DATABASE payments TO payments_sandbox;
   ```

   Create the role in SQL, never in the Console or with the API: those roles join `neon_superuser`
   and the page refuses them. Note the endpoint id (`ep-…`, without `-pooler`). The `payments`
   schema creates itself on first use. Store only synthetic data.
3. **Neon, app database.** The deployment needs its own app database for sign-in. Create a second
   Free project `v10r-sandbox-app`, run `bun run db:push` against it from maki, and use its address
   as this environment's `NEON_DATABASE_URL_PROD`. Never copy production's address or records.
4. **Vercel project and custom environment.** In the team, create a new project
   `v10r-payments-sandbox` from the CLI (`vercel link --project v10r-payments-sandbox` in a clean
   checkout), **not** from the Git import: no Git connection, so pushes build nothing. Never use the
   v10r project; the page refuses it. Keep Deployment Protection at Standard. Create the custom
   environment `payments-sandbox` and attach a domain (a `*.vercel.app` name or a subdomain such as
   `payments-sandbox.v10r.dev`). Keep "Enable access to System Environment Variables" on, so
   `VERCEL_ENV`, `VERCEL_TARGET_ENV` and `VERCEL_PROJECT_PRODUCTION_URL` reach the function.
5. **Variables, in the new project, scoped to `payments-sandbox` only.** New values, never production's:

   | Variable | Value |
   |---|---|
   | `PAYMENTS_SURFACE` | `stripe-sandbox` |
   | `PAYMENTS_SANDBOX_DEPLOYMENT` | `payments-sandbox` |
   | `PAYMENTS_SANDBOX_ORIGIN` | `https://<the attached domain>` |
   | `STRIPE_SANDBOX_SECRET_KEY` | the `rk_test_…` key |
   | `STRIPE_SANDBOX_WEBHOOK_SECRET` | from step 7 |
   | `PAYMENTS_SANDBOX_DATABASE_URL` | the `payments_sandbox` address of step 2 (pooled or direct) |
   | `PAYMENTS_SANDBOX_NEON_ENDPOINT` | the `ep-…` id of step 2 |
   | `PAYMENTS_SANDBOX_DATABASE_NAME` | `payments` |
   | `PAYMENTS_SANDBOX_DATABASE_ROLE` | `payments_sandbox` |
   | `NEON_DATABASE_URL_PROD` | the app database of step 3 |
   | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ENCRYPTION_KEY` | new values for this environment; the URL is the origin |
   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | a separate GitHub OAuth app whose callback is on the origin |
   | `ADMIN_USER_ID` | the owner's user id in the sandbox app database, after the first sign-in |

6. **Owner-only access.** Standard Deployment Protection keeps the environment's domain behind
   the owner's Vercel sign-in; the page also requires the admin. Stripe cannot sign in, so in the
   **new project's** settings create one *Protection Bypass for Automation* secret with the note
   `stripe-webhook` and use it only in step 7. It opens only this project's deployments (see
   [Webhook reachability](#webhook-reachability)); the webhook still refuses anything unsigned.
   **Unverified** until the first delivery: that Standard Protection covers the custom
   environment's domain and that the query-parameter bypass applies to it. Check both: the page
   asks for Vercel sign-in in a private window, and the first Stripe delivery answers 200.
7. **Webhook.** In the sandbox, add the endpoint
   `https://<origin>/api/webhooks/stripe?x-vercel-protection-bypass=<bypass secret>` for
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed` and `checkout.session.expired`; put its `whsec_…` into
   `STRIPE_SANDBOX_WEBHOOK_SECRET`.
8. **Deploy to the custom environment only** (separately approved; never `vr dp`, which is
   production), from the checkout linked to the new project:
   `vercel pull --environment=payments-sandbox`, `vercel build --target=payments-sandbox`,
   `vercel deploy --prebuilt --target=payments-sandbox`. **Unverified** in this repository.
9. **Run.** Sign in on the origin, open `/admin/payments`, check that it says "Sandbox ready", then:
   - pay €10 with `4242 4242 4242 4242`: the result shows `paid`, credited once;
   - start again and pay with `4000 0000 0000 0002`: Checkout shows the decline, the attempt stays
     `open`, nothing is credited;
   - start again and press back on Checkout: nothing is credited; the attempt expires when Stripe
     sends `checkout.session.expired` (24 hours by default);
   - resend the paid event from the dashboard: the webhook answers `duplicate`, still one credit;
   - open the page on another deployment address of the project: 404;
   - after rotating the bypass secret, an old-secret delivery is stopped by Vercel, not the app.
10. **Teardown.** In Stripe, delete the webhook endpoint, revoke the key, then delete the sandbox. In
    Vercel, revoke the bypass secret, then delete the `v10r-payments-sandbox` project (its domain,
    environment and variables go with it). In Neon, delete both projects. Remove the separate GitHub OAuth app.

The dashboard link on the page opens `https://dashboard.stripe.com/test/payments`; Stripe's switch
to the right sandbox is the owner's, and the link is unverified until that run.

## Evidence

| Claim | Fixture (Claude, offline) | Stripe Sandbox (owner) |
|---|---|---|
| €10 paid once, one credit | `stripe-sandbox.pglite.test.ts` | pending |
| Replay, concurrent and double events credit once | `stripe-sandbox.pglite.test.ts` | pending |
| Decline, cancel, late payment after expiry | `stripe-sandbox.pglite.test.ts` | pending |
| Wrong amount, currency, attempt id; unknown session; live event | `stripe-sandbox.pglite.test.ts`, `stripe.adapter.test.ts` | pending |
| Bad, forged, stale signature; tampered body | `stripe.adapter.test.ts` (signed with the library's test header) | pending |
| Checkout Session request (amount, EUR, attempt id, idempotency key) | `stripe.adapter.test.ts` (recorded request, no network) | pending |
| Owner isolation, retries with one key, attempt limit, concurrent starts, failed starts | `stripe-sandbox.pglite.test.ts` | pending |
| Off in production and on any missing or inconsistent setting | `stripe-sandbox.test.ts` | pending |
| Approved custom environment of a dedicated project and exact origin only; production, the v10r project, unknown identity, plain previews and other hosts answer 404 | `stripe-sandbox.test.ts`, `admin/payments/refusal.test.ts`, `api/webhooks/stripe/refusal.test.ts` | pending (step 9, last case) |
| Sandbox database identified positively: direct and pooled addresses, default port, overrides, declared endpoint, database and role | `stripe-sandbox.test.ts` | pending |
| A refusal opens no database connection, creates no schema and calls no provider | both `refusal.test.ts` files (a recording `Pool` and adapter) | — |
| A privileged or unexpected connected role is refused before the schema | `stripe-sandbox-store.pglite.test.ts` (Postgres catalog), both `refusal.test.ts` files | pending (real Neon role) |

### What the fixtures do not prove

- **Actual Stripe delivery.** Fixtures are signed with the same HMAC scheme, not sent by Stripe.
  That Stripe reaches the webhook through Deployment Protection with the dedicated project's bypass
  secret, with the real `whsec_`, and that its event shape still matches, is shown only by the
  owner run.
- **PostgreSQL concurrency.** PGlite runs one connection, so the concurrency cases prove the logic
  serialised, not two database sessions racing. Under real Postgres the same guarantees rest on the
  advisory lock, the row lock in `recordEvent` and the unique keys; two simultaneous deliveries on
  Neon are part of the owner run (resend twice quickly).
- **Neon and Vercel identity.** The fixtures use the documented shapes of Neon hosts and Vercel
  system variables. That `VERCEL_TARGET_ENV` carries the custom environment's name at run time,
  and that a SQL-created Neon role is outside `neon_superuser`, is confirmed only when the page says
  "Sandbox ready" on the real deployment.
- **Desktop and mobile acceptance.** Hosted Checkout on a phone and a desktop browser, end to end,
  belongs to #270 and is not claimed here.

## Retained from the simulator (#273 at 229552a)

| #273 case | Now |
|---|---|
| €10 paid once; repeated notification once; cancel then late payment is a conflict; retry is a new attempt | kept, as signed Stripe fixtures |
| Two browsers apart (ownership, history, request keys) | kept as owner isolation and per-owner request keys |
| Attempts bounded per browser and per process; in-flight starts counted; copies of one key share a slot; failed start keeps its count | kept as the attempt limit in the store |
| Decline keeps the attempt open | covered by Checkout itself (no event until expiry or async failure) |
| Unguessable session token, forgotten browsers, local-only listener, port and cookie mechanics, simulator addresses | dropped: simulator-only |
