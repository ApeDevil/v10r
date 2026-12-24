---
title: "In-app SSE stream & notification center"
description: "One SSE route serves notifications in real time over two transports: an in-memory connection map on a persistent host, Redis pub/sub on Vercel serverless; the…"
category: "Notifications"
---

# In-app SSE stream & notification center

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Notifications · **Tier:** light · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · **Risk:** low — same-origin authenticated stream, connection-limited

One SSE route serves notifications in real time over two transports: an in-memory connection map on a persistent host, Redis pub/sub on Vercel serverless; the account pages re-run their load via invalidate() instead of holding a stream open.

**When to use:** Use when the UI needs near-real-time in-app notification delivery without standing up a third-party pub/sub service.

**Capabilities:** sse stream · notification center · sse streaming

[Explore its composition, dependencies, evidence and adoption plan](/ontology/notification-stream)

**Needs:** required relational-db · conditional key-value-store (when the host is serverless, where pub/sub replaces the in-memory connection map)

## Avoid when

- Clients must receive every event — neither transport replays what was sent while a client was disconnected, so the stored inbox stays the source

## Alternatives

- **Polling the unread count** — prefer when a delay of a minute is acceptable and held-open serverless functions cost more than the requests

## Docs

- [docs/blueprint/app-shell/notifications.md](/docs/blueprint/app-shell/notifications) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/notifications.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/notifications.md))
- [docs/blueprint/analytics/activation.md](/docs/blueprint/analytics/activation) — Live events feed — An unauthenticated, self-limiting SSE stream at /api/analytics/stream pushes live event-style updates for the showcase demo, using synthetic rather than production data. Use as a template for a rate-limited public SSE endpoint that streams live-looking activity without exposing real user data. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/analytics/activation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/analytics/activation.md))

## Code

- `src/lib/server/notifications/stream.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/stream.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/stream.ts))
- `src/routes/api/notifications/stream/+server.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/notifications/stream/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/notifications/stream/+server.ts))
- `src/lib/server/showcases/live-analytics/stream.ts` — Live events feed: bounded synthetic stream ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/live-analytics/stream.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/live-analytics/stream.ts))
- `src/lib/showcases/analytics/live-stream-session.ts` — Live events feed: finite retry, pause and manual resume ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/analytics/live-stream-session.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/analytics/live-stream-session.ts))
- `src/routes/api/analytics/` — Live events feed ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api/analytics) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api/analytics))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/notifications/stream.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A persistent host uses the in-memory registry and never Redis, serverless publishes without a local copy, and a failed publish degrades to local delivery; concurrent streams per user are capped. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/stream.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/stream.test.ts))
- unit-test `src/lib/server/notifications/stream-route.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The stream answers 401 without a session and carries only its own user's events. It frees its slot and timers when the client leaves, also during the first count, and ends itself before the platform would. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/stream-route.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/stream-route.test.ts))

## Proof

- [`/showcases/notifications/send`](/showcases/notifications/send)
- [`/showcases/analytics/live`](/showcases/analytics/live) — Live events feed

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Notification router, outbox and delivery worker](/docs/pattern-library/notification-outbox) (optional)


---

_Machine-readable record: `notification-stream` in `pattern-library/registry.json`._
