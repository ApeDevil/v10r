---
draft: true
---

# Payments: the local contribution simulator

A development-only page that runs a €10 contribution through the payment core (#267) with the
simulator payment provider: success, decline, cancel, retry and a repeated notification, offline,
with synthetic data. Built for PAY-03 (#268) of program #265. It never reaches Stripe, needs no
credential, and does not exist outside a developer machine.

## Run it

1. Start the dev server with the switch on: `PAYMENTS_SURFACE=simulator bun run dev` (locally
   inside the container: `podman exec -e PAYMENTS_SURFACE=simulator v10r bun run dev`, or put
   `PAYMENTS_SURFACE=simulator` in the local `.env` and restart).
2. Open `/payments-simulator`.
3. **Success.** Keep 1000 cents (€10) and contribute. On the simulated checkout choose *Pay
   (succeeds)*: status `paid`, `credited once`.
4. **Repeated notification.** Choose *Deliver the provider notification again* as often as you
   like: "already processed: nothing changed", still `credited once`.
5. **Decline.** Back to the form, contribute again, choose *Pay (declined)*: the attempt stays
   `open` and `not credited`; you may pay again on the same checkout or cancel.
6. **Retry.** Back to the form and contribute again: a new attempt. The earlier open attempt is
   now `expired` and never credits (the list under the form shows both).
7. **Cancel.** On an open checkout choose *Cancel and return*: `expired`, `not credited`.
8. **Refusals.** Enter `10.00`, `99` or `10001` cents: the server refuses before anything is
   written.

The browser spec `tests/browser/payments-simulator.spec.ts` walks steps 3 to 8 and fails if the
page loads any script or makes any request to another origin. Run it against a dev server that has
the switch on: `PLAYWRIGHT_BASE_URL=http://localhost:5173 bunx playwright test payments-simulator`.
Without the switch it is skipped.

## What keeps it local

| Layer | Rule | Where |
|---|---|---|
| Build | `(dev)` routes answer 404 in any production build (`devRouteGuard`), and the store's PGlite import sits behind `import.meta.env.DEV`, so a build carries no store | `src/hooks.server.ts`, the route's `+server.ts` |
| Surface switch | GET and POST answer 404 unless `PAYMENTS_SURFACE` is exactly `simulator` | `resolvePaymentsSurface` |
| Environment | any `VERCEL` value, or `VERCEL_ENV` `production` or `preview`, keeps it closed whatever the switch says | `resolvePaymentsSurface` |
| No network | the simulator payment provider returns a local checkout address; events are built in process | `simulator-provider.ts`, its PGlite test stubs `fetch` to fail |
| Same origin only | a POST whose `Origin` is not the page's own answers 403 (the site-wide cross-site form check is off in dev, so the endpoint checks itself); the attempts cookie is `SameSite=Strict` | the route's `+server.ts` |
| No client code | an endpoint, not a page: it renders a server-only component with `svelte/server` into plain HTML forms, so the build has no client route and no script for it; its Content-Security-Policy is `default-src 'none'` (inline style and same-origin forms only) | the route's `+server.ts`, `_components/ContributionSimulator.svelte` |

## Choices

- **In-memory store.** The page keeps attempts in an in-memory PGlite inside the dev server
  process instead of the local file the design review proposed: synthetic data leaves nothing
  behind, so no teardown step is needed. A restart starts empty.
- **Bounded.** At most 200 attempts per dev server process; the browser remembers its last five
  attempts in a strict, http-only cookie scoped to `/payments-simulator`.
- **Decline keeps the attempt open**, as Stripe Checkout does: a decline sends no event. Cancel
  expires the attempt at once (Stripe would expire the session later).
- **Not listed** on `/showcases` (decision D3).

Simulation is not Stripe Sandbox evidence. Sandbox evidence comes from the Stripe adapter (#269)
and the owner's walkthrough (#270).
