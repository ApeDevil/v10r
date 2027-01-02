---
title: "One-time payment"
description: "Takes a single card payment on the payment company's own page and believes only its signed confirmation."
category: "External Integrations"
---

# One-time payment

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** External Integrations · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 5/6 invariants verified, 1 partial · **Risk:** high — money; v10r proves the flow in test mode and against a stand-in, never with a live key

A single card payment through the provider’s hosted checkout: the server fixes the amount, opens an attempt and sends the visitor away; only the provider’s signed event, never the return page, marks it paid, and it counts once. v10r runs it in Stripe’s test mode only.

**When to use:** Use to take one payment for a fixed or bounded amount: a donation, a ticket, a small shop order, without handling card data yourself.

**Capabilities:** one-time payments · hosted checkout · payment webhooks

[Explore its composition, dependencies, evidence and adoption plan](/ontology/one-time-payment)

**Needs:** required external-api, relational-db · v10r's implementation uses key-value-store

## Avoid when

- Subscriptions, saved cards or refunds are the job: this record has no billing cycle, stored method or money going back
- Payment is taken in person or by invoice

## Alternatives

- **A payment link made in the provider’s dashboard** — prefer when a few products, and nobody needs the result in your database
- **A merchant of record (sells in its own name and handles sales tax)** — prefer when you sell digital goods to many countries

## Docs

- [docs/blueprint/payments/walkthrough.md](/docs/blueprint/payments/walkthrough) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/payments/walkthrough.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/payments/walkthrough.md))

## Code

- `src/lib/server/payments/contract.ts` — Attempt, provider and store as provider-neutral types ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/contract.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/contract.ts))
- `src/lib/server/payments/contribution.ts` — Start an attempt, record an event ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/contribution.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/contribution.ts))
- `src/lib/server/payments/attempt-lifecycle.ts` — What an event may change ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/attempt-lifecycle.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/attempt-lifecycle.ts))
- `src/lib/server/payments/sql-payment-store.ts` — The rules again as database constraints ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/sql-payment-store.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/sql-payment-store.ts))
- `src/lib/server/payments/stripe.adapter.ts` — Test-mode checkout and signature check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/stripe.adapter.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/stripe.adapter.ts))
- `src/routes/api/webhooks/stripe/+server.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/webhooks/stripe/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/webhooks/stripe/+server.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/payments/payments.pglite.test.ts` — verifies (passed, current) · covers credited-once, settled-is-final, server-fixes-amount, retry-is-same-attempt ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/payments.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/payments.pglite.test.ts))
- db-test `src/lib/server/payments/stripe-sandbox.pglite.test.ts` — verifies (passed, current) · covers signed-event-decides (partly), credited-once, owner-reads-own ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/stripe-sandbox.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/stripe-sandbox.pglite.test.ts))
- unit-test `src/lib/server/payments/stripe.adapter.test.ts` (1 selected test group) — partially verifies (passed, current) · covers signed-event-decides (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/stripe.adapter.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/stripe.adapter.test.ts))
- unit-test `src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts` — verifies (passed, current) · covers settled-is-final ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/payments/attempt-lifecycle.exhaustive.test.ts))

## Proof

- [`/showcases/payment-walkthrough`](/showcases/payment-walkthrough)

## Invariants

- `signed-event-decides` [partially verified] Only an event whose signature was verified marks a payment paid. The return page reads and changes nothing.
- `credited-once` [verified] An attempt earns at most one credit, however often, in whatever order or at the same time its events arrive.
- `settled-is-final` [verified] Paid, failed and expired never change again; money that arrives after a failure or an expiry is reported as a conflict, not credited.
- `server-fixes-amount` [verified] The server checks amount and currency before anything is written or sent, and an event with another amount is recorded without credit.
- `retry-is-same-attempt` [verified] The same request key leads to the same attempt and the same checkout; after an unclear answer the retry reuses the provider’s idempotency key.
- `owner-reads-own` [verified] An attempt is shown only to the person who started it.

## Emulation notes

- Check the signature over the raw body, before any JSON parsing. A parsed and re-written body has another signature.
- Store the event id with a unique constraint in the same transaction as the credit. Providers send events again, out of order, and two at once.
- Answer the provider quickly with 2xx once the event is recorded, also for one that changes nothing. Any other answer makes it try again for days.
- Show “we are confirming your payment” on the return page until the event arrived; it can take minutes with bank methods.
- Money is whole cents as an integer with its currency, never a decimal number.
- Before real money: a live key, receipts, refunds, tax and the legal texts are yours to add. v10r has run none of them.

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `one-time-payment` in `pattern-library/registry.json`._
