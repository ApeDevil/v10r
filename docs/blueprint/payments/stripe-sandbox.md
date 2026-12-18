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

The page answers 404 in production; the webhook answers 404 whenever the sandbox is not ready. Every
condition below must hold; the first that fails names the reason the page shows the owner.

| Reason | Rule |
|---|---|
| `switched_off` | `PAYMENTS_SURFACE` is exactly `stripe-sandbox`. There is no `live` value. |
| `production` | `VERCEL_ENV` is not `production` and the request host is not `v10r.dev` or `www.v10r.dev`. |
| `key_not_sandbox` | `STRIPE_SANDBOX_SECRET_KEY` starts `sk_test_` or `rk_test_` (allowlist). The adapter checks again before it builds a client. |
| `webhook_secret_missing` | `STRIPE_SANDBOX_WEBHOOK_SECRET` is a `whsec_` secret. |
| `storage_missing` | `PAYMENTS_SANDBOX_DATABASE_URL` is a `postgres://` or `postgresql://` URL. |
| `storage_not_isolated` | That URL is not `NEON_DATABASE_URL_PROD` and does not share its host and port. |

This revises layer 2 of the [design review](./design-review.md#5-sandbox-isolation-fail-closed-in-five-layers):
a nonproduction Vercel deployment is now allowed, production stays refused by environment and by
host. Layers 3 and 4 are as designed. Layer 5 now means: the Stripe keys and the sandbox database
URL exist only in the isolated deployment's environment, never in production's.

Then the server, not the browser, decides everything that matters:

- **Owner and attempt access.** `GET` and `POST` call `requireAdmin`; an attempt carries the
  `ownerId` of the admin who started it and `readOwnedAttempt` shows it to nobody else.
- **CSRF.** The start form posts to the same address; the handler refuses any other `Origin`, and
  the production hook checks it again.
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
approval of a nonproduction deployment.

1. **Sandbox.** In the Stripe Dashboard, create a sandbox for v10r development. Do not activate live
   payments.
2. **Key.** Create a restricted key `rk_test_…` with write access to Checkout Sessions (an `sk_test_`
   key also works for a first run).
3. **Storage.** Create a separate Neon project or branch for payment tests. Its endpoint host must
   differ from production's. The payment schema creates itself on first use.
4. **Deployment environment** (the isolated deployment only, never production):
   `PAYMENTS_SURFACE=stripe-sandbox`, `STRIPE_SANDBOX_SECRET_KEY`, `PAYMENTS_SANDBOX_DATABASE_URL`,
   and `ADMIN_USER_ID` for the owner's account.
5. **Webhook.** In the sandbox, add an endpoint `https://<deployment>/api/webhooks/stripe` for
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed` and `checkout.session.expired`; put its `whsec_…` into
   `STRIPE_SANDBOX_WEBHOOK_SECRET` and redeploy.
6. **Run.** Sign in, open `/admin/payments`, check that it says "Sandbox ready", then:
   - pay €10 with `4242 4242 4242 4242`: the result shows `paid`, credited once;
   - start again and pay with `4000 0000 0000 0002`: Checkout shows the decline, the attempt stays
     `open`, nothing is credited;
   - start again and press back on Checkout: nothing is credited; the attempt expires when Stripe
     sends `checkout.session.expired` (24 hours by default);
   - resend the paid event from the dashboard: the webhook answers `duplicate`, still one credit.
7. **Teardown.** Remove the webhook endpoint, revoke the key, delete the test database, and unset
   the variables.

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

PGlite runs one connection, so the concurrency cases prove the logic serialised, not two database
sessions racing. Under real Postgres the same guarantees rest on the advisory lock, the row lock in
`recordEvent` and the unique keys.

## Retained from the simulator (#273 at 229552a)

| #273 case | Now |
|---|---|
| €10 paid once; repeated notification once; cancel then late payment is a conflict; retry is a new attempt | kept, as signed Stripe fixtures |
| Two browsers apart (ownership, history, request keys) | kept as owner isolation and per-owner request keys |
| Attempts bounded per browser and per process; in-flight starts counted; copies of one key share a slot; failed start keeps its count | kept as the attempt limit in the store |
| Decline keeps the attempt open | covered by Checkout itself (no event until expiry or async failure) |
| Unguessable session token, forgotten browsers, local-only listener, port and cookie mechanics, simulator addresses | dropped: simulator-only |
