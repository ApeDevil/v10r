---
draft: true
---

# Payments

A reusable one-time payment, proven with a voluntary EUR contribution against Stripe-hosted
Checkout in an isolated Stripe Sandbox (program #265). Development only: no live
mode exists, and the surface is inert in production. These pages are drafts: they stay off the
published docs site until the pieces are built, and are read here in the repository.

## Files

| File | Topics |
|------|--------|
| **[design-review.md](./design-review.md)** | • Scope, reuse of existing patterns, and why a later `vr dp` must find the code inert<br>• Data flow, attempt lifecycle, trust boundaries<br>• Sandbox isolation in five fail-closed layers (surface switch, environment, key allowlist, event mode, credential placement)<br>• Persistence without the production database (PGlite local store)<br>• Cost controls (the seven questions), exactly-once recording, failure cases<br>• Pieces #267–#270, decisions D1–D5, owner steps, safety blockers, Stripe guidance read 2026-12-14 |
| **[stripe-sandbox.md](./stripe-sandbox.md)** | • The owner-only `/admin/payments` test page and the `/api/webhooks/stripe` webhook (#269)<br>• Fail-closed configuration, owner and attempt access, attempt limit, exactly-once recording<br>• Managed-service reuse decision, the core reassessed, owner setup, evidence, what was kept from the retired simulator |
| **[owner-acceptance.md](./owner-acceptance.md)** | • The owner's desktop and phone run of the €10 Stripe Sandbox test (#270): pay, decline, cancel, retry, duplicate delivery, reset, teardown, result table<br>• Offline evidence, sandbox events and owner acceptance kept apart; the real-Postgres concurrency rehearsal |
| **[walkthrough.md](./walkthrough.md)** | • The public showcase `/showcases/payment-walkthrough`: a browser-only simulation of the €10 contribution, its five scenarios and how it stays isolated from the payment core |
| **[`src/lib/server/payments/`](../../../src/lib/server/payments/)** (code) | • The provider-independent core: integer-cent EUR amounts (`amount.ts`), the attempt lifecycle and event decision (`attempt-lifecycle.ts`), the `PaymentProvider` and `PaymentStore` ports (`contract.ts`), starting a contribution and recording provider events (`contribution.ts`), the SQL store with its own schema (`sql-payment-store.ts`), the Stripe Sandbox configuration and store (`stripe-sandbox.ts`, `stripe-sandbox-store.ts`)<br>• No provider SDK: only a payments `*.adapter.ts` may import one (`architecture.gate.test.ts`) |
