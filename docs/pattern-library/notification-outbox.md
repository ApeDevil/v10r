---
title: "Notification router, outbox and delivery worker"
description: "Makes sure a notification is sent once, even when a service is down for a while."
category: "Notifications"
---

# Notification router, outbox and delivery worker

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Notifications · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — internal queue/dispatch, no direct external call from the router itself

sendNotification() writes an in-app record and evaluates the settings matrix. After the response it queues one outbox row per channel, then claims and sends them. A worker on containers or a cron sweep on Vercel retries what failed. Once a row is queued, delivery is at-least-once.

**When to use:** Use as the single entry point for sending any multi-channel notification instead of calling a channel provider directly.

**Capabilities:** notification routing · outbox pattern · delivery log

[Explore its composition, dependencies, evidence and adoption plan](/ontology/notification-outbox)

**Needs:** required relational-db · conditional email-delivery (when the email channel is enabled; via notification-channels), external-api (when chat channels are enabled (Telegram bot API, Discord); via notification-channels), scheduler (when the host has no persistent process to run the delivery worker (serverless: a cron sweep retries what the request could not deliver)) · optional key-value-store (via notification-stream)

## Avoid when

- A failed message must be retried within minutes and the host has no persistent process: the first attempt leaves right after the response, but its retry waits for the daily sweep
- The external message must never be lost: rows are queued after the response, so a crash in between keeps the in-app record but sends nothing. Insert the outbox row in the business transaction instead

## Alternatives

- **A hosted queue that calls the app back (QStash, SQS with a consumer)** — prefer when the host is serverless and a failed external message must be retried within seconds

## Docs

- [docs/blueprint/notifications/routing.md](/docs/blueprint/notifications/routing) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/notifications/routing.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/notifications/routing.md))
- [docs/blueprint/notifications/schema.md](/docs/blueprint/notifications/schema) — Schema & delivery log — The multi-channel schema adds per-user channel-connection tables, verification tokens, and push subscriptions, plus a notification_deliveries table logging per-channel send status. Use as the reference schema when modeling a new channel connection or auditing delivery outcomes. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/notifications/schema.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/notifications/schema.md))

## Code

- `src/lib/server/notifications/router.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/router.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/router.ts))
- `src/lib/server/notifications/outbox.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/outbox.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/outbox.ts))
- `src/lib/server/db/schema/notifications/` — Schema & delivery log ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/schema/notifications) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/schema/notifications))
- `src/lib/server/notifications/send.ts` — sendNotification(): in-app row first, external routing after the response ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/send.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/send.ts))
- `src/lib/server/notifications/deliver.ts` — One delivery: claim, send, report. Shared by the request and the worker ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/deliver.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/deliver.ts))
- `src/lib/server/jobs/notification-delivery.ts` — The worker: reclaim, claim in batches, send, report under the fence ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/notification-delivery.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/notification-delivery.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/notifications/outbox.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: createDeliveries writes one immediately-due pending row per channel; claimDeliveries moves due pending rows to processing with attempts incremented and never hands one row to two sequential claimers. markSent and markFailed apply only under a matching attempts fence; failures requeue with backoff, dead-letter at the budget, or fail when not retryable. reclaimStaleDeliveries requeues lapsed processing rows with CLAIM_EXPIRED, without bumping attempts, and leaves every other status alone. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/outbox.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/outbox.pglite.test.ts))
- db-test `src/lib/server/jobs/notification-delivery.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The delivery worker sends a pending row and marks it sent, holds a failed row until its backoff elapses, and fails rows with no channel (NO_CHANNEL) or no recipient (NO_RECIPIENT) while counting the attempt. A throwing provider is contained to its own row as WORKER_ERROR, a Telegram 403 deactivates the account, a lapsed claim is reclaimed before draining, and overlapping drains in one process do not stack. One run drains several batches, stops claiming once its time budget is spent and leaves the rest due; every retry of a delivery carries the same idempotency key. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/notification-delivery.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/notification-delivery.pglite.test.ts))
- unit-test `src/lib/server/notifications/send.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A failing external route never fails sendNotification; push skips the outbox, and a failure of either leaves the other alone; quiet hours drop external channels but keep the in-app record, and security alerts are exempt. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/send.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/send.test.ts))
- db-test `src/lib/server/notifications/immediate-delivery.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: On a platform without a persistent process, Telegram and Discord messages leave in the lifecycle of the request, whatever the digest setting; the daily sweep sends none of them again, also when it overlaps the request. A refused message stays queued for the daily sweep and holds no other channel up. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/immediate-delivery.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/immediate-delivery.pglite.test.ts))

## Proof

- [`/showcases/notifications/pipeline`](/showcases/notifications/pipeline)

## Relationships

**Composes (constituents of its solution)**

- [Channel providers](/docs/pattern-library/notification-channels) — required: Queued rows are delivered through the provider interface of each channel.
- [Settings matrix](/docs/pattern-library/notification-settings-matrix) — required: sendNotification evaluates the user’s channel-by-type matrix before queueing.
- [In-app SSE stream & notification center](/docs/pattern-library/notification-stream) — optional when in-app notifications should arrive live: The in-app record can be pushed over SSE; without it the notification centre shows it on the next load.

**References (context only, never a step)**

- [Jobs and scheduling](/docs/pattern-library/job-scheduling) — In v10r the serverless sweep is the registered notification-delivery job; the contract is the conditional scheduler need, the job registry is this implementation's way of meeting it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `notification-outbox` in `pattern-library/registry.json`._
