---
draft: true
---

# Payments

A reusable one-time payment, proven with a voluntary EUR contribution against a local simulator
and Stripe-hosted Checkout in an isolated Stripe Sandbox (program #265). Development only: no live
mode exists, and the surface is inert in production. These pages are drafts: they stay off the
published docs site until the pieces are built, and are read here in the repository.

## Files

| File | Topics |
|------|--------|
| **[design-review.md](./design-review.md)** | • Scope, reuse of existing patterns, and why a later `vr dp` must find the code inert<br>• Data flow, attempt lifecycle, trust boundaries<br>• Sandbox isolation in five fail-closed layers (surface switch, environment, key allowlist, event mode, credential placement)<br>• Persistence without the production database (PGlite local store)<br>• Cost controls (the seven questions), exactly-once recording, failure cases<br>• Pieces #267–#270, decisions D1–D5, owner steps, safety blockers, Stripe guidance read 2026-12-14 |
| **[local-showcase.md](./local-showcase.md)** | • The development-only contribution simulator at `/payments-simulator` (#268): how to run it, the owner test steps for success, decline, cancel, retry and a repeated notification<br>• What keeps it local: build guard, `PAYMENTS_SURFACE=simulator`, hosted-environment refusal, its own loopback-only listener (port 5174) and the Podman network boundary, attempts bound to a browser session, no network, no client code |
| **[walkthrough.md](./walkthrough.md)** | • The public showcase `/showcases/payment-walkthrough`: a browser-only simulation of the €10 contribution, its five scenarios and how it stays isolated from the payment core |
| **[`src/lib/server/payments/`](../../../src/lib/server/payments/)** (code) | • The provider-independent core: integer-cent EUR amounts (`amount.ts`), the attempt lifecycle and event decision (`attempt-lifecycle.ts`), the `PaymentProvider` and `PaymentStore` ports (`contract.ts`), starting a contribution and recording provider events (`contribution.ts`), the SQL store with its own schema for a local PGlite file (`sql-payment-store.ts`)<br>• No provider SDK: only a payments `*.adapter.ts` may import one (`architecture.gate.test.ts`) |
