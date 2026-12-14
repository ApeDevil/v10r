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
