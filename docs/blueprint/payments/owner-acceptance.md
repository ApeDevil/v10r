---
draft: true
---

# Owner acceptance: the €10 Stripe Sandbox test

PAY-05 (#270) of program #265. Step-by-step instructions for ApeDevil to test a €10 contribution
end to end on a desktop and on a phone: success, decline, cancel, retry, the verified status, a
duplicate delivery, a reset and a safe teardown. Everything happens in a Stripe Sandbox: test cards,
no real money, no live mode.

This page is about the admin-only test page `/admin/payments`. The public
[Payment Walkthrough showcase](./walkthrough.md) is a separate browser-only simulation and is not
part of this test.

## Three kinds of evidence, kept apart

| Kind | Who produces it | Where it is recorded | State |
|---|---|---|---|
| **Offline evidence** | Claude, with test fixtures and a throwaway local Postgres; nothing leaves the machine | [Offline evidence](#offline-evidence) below | done |
| **Sandbox events** | Stripe, when you run the steps below: real Checkout Sessions and signed webhooks in your Stripe Sandbox | the Stripe Sandbox dashboard (Events and Webhooks) and the result table you fill in | pending |
| **Owner acceptance** | you, after the run: the flow works on desktop and phone and reads clearly | your word on #270 | pending |

Offline evidence never stands in for the other two. If the run cannot happen (no approval for the
deployment, no credentials, no storage), the last two stay **pending** and nothing else changes.

## Before you start

The run needs the isolated sandbox deployment of
[stripe-sandbox.md § Owner setup](./stripe-sandbox.md#owner-setup-on-an-isolated-deployment),
steps 1 to 8. Creating and deploying it is a separate decision, not covered by #270. Stop at any
step that shows a price.

You need:

- a desktop browser and a phone browser, both able to sign in to Vercel and GitHub;
- the Stripe Sandbox dashboard open on the desktop (Developers → Events, and Developers → Webhooks);
- the result table at the end of this page, to note what you saw.

Test cards (any future expiry date, any three-digit CVC, any postcode):

| Card | Meaning |
|---|---|
| `4242 4242 4242 4242` | pays |
| `4000 0000 0000 0002` | declined |

## Desktop run

1. **Open the page.** Go to `https://<sandbox origin>/admin/payments`. Sign in to Vercel if asked,
   then with GitHub. The page must say **Sandbox ready**. If it says **Disabled: …**, the reason
   names the setting to fix; stop and fix that first.
2. **Pay €10.** Press **Contribute €10.00 in Stripe Checkout**. Stripe's own Checkout page opens
   and shows €10.00. Pay with `4242 4242 4242 4242`. You come back to the test page.
3. **Read the verified status.** The **Verified result** box shows the attempt, €10.00, status
   `paid` and **credited once**. If it still shows `open` with "Waiting for Stripe's signed event",
   reload after a few seconds: the status changes only when Stripe's signed event arrives, never
   because you came back from Checkout.
4. **Check Stripe's side.** In the dashboard, under Events, find `checkout.session.completed` for
   this payment. Under Webhooks, open the endpoint and that delivery: the response is 200 with
   `"outcome":"applied"`.
5. **Duplicate delivery.** On that event, press **Resend** (or run `stripe events resend <event id>`
   from a terminal signed in to the sandbox). The new delivery answers 200 with
   `"outcome":"duplicate"`. Reload the test page: still `paid`, still **credited once**.
6. **Decline, then retry in the same Checkout.** Go back to `/admin/payments` (a fresh page gives a
   fresh form). Press the button, pay with `4000 0000 0000 0002`. Checkout shows that the card was
   declined and stays open; no event reaches v10r. Now enter `4242 4242 4242 4242` in the same
   Checkout and pay. Back on the test page: `paid`, **credited once**, one attempt for both cards.
7. **Cancel.** Start again, and on Checkout press the back arrow (top left) instead of paying. You
   return to the test page: status `open`, **not credited**. Nothing else happens until Stripe
   expires the session (24 hours by default); then a `checkout.session.expired` event arrives and
   the status becomes `expired`, still not credited. You do not have to wait for that today; to see
   it at once, expire the session from a terminal with
   `stripe checkout sessions expire <cs_test_… id>`.
8. **Retry after a cancel.** Start again and pay with `4242 4242 4242 4242`. This is a new attempt:
   `paid`, **credited once**. The cancelled attempt stays uncredited.
9. **Someone else's attempt.** Copy the address of a result page, open it in a private window
   signed in as another GitHub account (or not signed in): no result is shown to anyone but you.

## Phone run

Use the same sandbox origin on the phone.

1. Open `https://<sandbox origin>/admin/payments`, sign in to Vercel and GitHub. **Sandbox ready**
   appears, and the page fits the screen without zooming.
2. Pay €10 with `4242 4242 4242 4242`. If Checkout offers Apple Pay, Google Pay or Link, choose the
   card form instead, so the test card is used. Back on the page: `paid`, **credited once**.
3. Start again, pay with `4000 0000 0000 0002`: the decline is shown in Checkout. Then pay with
   `4242 4242 4242 4242` in the same Checkout: `paid`, **credited once**.
4. Start again and leave Checkout with its back arrow: `open`, **not credited**.
5. On the desktop dashboard, resend the phone's paid event: 200 `"outcome":"duplicate"`; the phone
   page, reloaded, still shows **credited once**.

## Optional: a delayed payment

If Checkout offers SEPA Direct Debit, pay with one of Stripe's SEPA test IBANs from
[docs.stripe.com/testing](https://docs.stripe.com/testing). The page first shows `processing`, then
`paid` (or `failed`) when `checkout.session.async_payment_succeeded` (or `…_failed`) arrives.
Skip this if SEPA is not offered; the offline evidence covers the order of these events.

## Reset between runs

The page allows 10 attempts per hour for one owner. To start over before the hour is up, or to
clear test data:

1. In the Neon console, open the `v10r-payments-sandbox` project → SQL editor, connected to the
   database `payments` **as the role `payments_sandbox`**.
2. Run `DROP SCHEMA payments CASCADE;`. This removes only the test attempts, events and credits.
   The schema recreates itself on the next page load.

Stripe keeps its own record of the test payments in the sandbox; that does not need a reset.

## Teardown

When the run is finished, or if anything looks wrong, remove everything in this order:

1. **Stripe:** delete the webhook endpoint, revoke the restricted `rk_test_…` key, then delete the
   sandbox.
2. **Vercel:** revoke the Protection Bypass secret, then delete the `v10r-payments-sandbox`
   project; its custom environment, domain and variables go with it.
3. **Neon:** delete the `v10r-payments-sandbox` and `v10r-sandbox-app` projects.
4. **GitHub:** delete the separate OAuth app made for the sandbox.
5. **Check production is untouched:** `https://v10r.dev/admin/payments` and a POST to
   `https://v10r.dev/api/webhooks/stripe` both answer 404, as they did before.

## Result table

Fill in one row per step; keep the Stripe event id so a reviewer can find it in the dashboard.

| Device | Step | Expected | Seen | Stripe event id |
|---|---|---|---|---|
| desktop | 2–3 pay €10 | `paid`, credited once | | |
| desktop | 5 resend | 200 `duplicate`, still credited once | | |
| desktop | 6 decline then pay | decline shown; then `paid`, credited once | | |
| desktop | 7 cancel | `open`, not credited (later `expired`) | | |
| desktop | 8 retry | new attempt `paid`, credited once | | |
| desktop | 9 other account | no result shown | | — |
| phone | 2 pay €10 | `paid`, credited once | | |
| phone | 3 decline then pay | decline shown; then `paid`, credited once | | |
| phone | 4 cancel | `open`, not credited | | |
| phone | 5 resend | 200 `duplicate`, still credited once | | |
| — | teardown | all removed; production 404 | | — |

## Offline evidence

Run by Claude on 2026-12-20, no network, no credentials. All in the repository:

| Case | Where |
|---|---|
| €10 paid once; replayed, concurrent and double events credit once; decline, cancel, late payment after expiry; mismatches; unknown session; live events; attempt limit and concurrent starts | `src/lib/server/payments/stripe-sandbox.pglite.test.ts`, `payments.pglite.test.ts` (#267, #269) |
| Failure or expiry arriving after a payment; a completion arriving after a failure; an expiry while a delayed payment is processing | `stripe-sandbox-failures.pglite.test.ts` |
| Payment, failure and expiry racing on one attempt; a local expiry racing a payment | `stripe-sandbox-failures.pglite.test.ts` |
| 70 shuffled orders of five events delivered three times each, one after another and all at once: each event recorded once, the outcome matches the lifecycle, credit only when `paid` | `stripe-sandbox-failures.pglite.test.ts` |
| Decline then retry, cancel then retry, a decline and a second card in one Checkout; an event of one session naming another attempt | `stripe-sandbox-failures.pglite.test.ts` |
| After every test: no credit without a paid attempt, no paid attempt without its credit, no second credit, credit amount equals the attempt's | `stripe-sandbox-failures.pglite.test.ts` (checked after each test) |
| Unsigned, forged, stale and tampered deliveries, and live events, write nothing | `stripe-sandbox-failures.pglite.test.ts`, `stripe.adapter.test.ts` |
| The webhook answers 400 to a bad signature or a live event and 413 to an oversized body, without opening the database | `src/routes/api/webhooks/stripe/refusal.test.ts` |
| The same guarantees under **real** PostgreSQL concurrency: 16 connections, 600 deliveries at once, 32 copies of one event, 50 + 50 races, 12 starts at the last free slot | `scripts/payments/postgres-concurrency-rehearsal.ts` against a throwaway local PostgreSQL 16; 7/7 in three runs |

The PGlite tests run in `bun run validate`. PGlite has one connection, so there they prove the
rules with calls interleaved, not two database sessions racing; the rehearsal script closes that
gap on a real server. It refuses any address that is not loopback, because it drops and recreates
the `payments` schema:

```bash
bun scripts/payments/postgres-concurrency-rehearsal.ts postgres://<user>@127.0.0.1:<port>/<database>
```

What offline evidence cannot show: that Stripe reaches the webhook through Vercel Deployment
Protection, that Stripe's real event shape still matches the fixtures, that Neon and Vercel report
the identities the page checks, and how Checkout looks on your phone. Those are the run above.
