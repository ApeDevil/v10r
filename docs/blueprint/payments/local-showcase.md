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
9. **Another browser.** Copy an open checkout's address into a private window (or another
   browser): it answers 404, and that window's list is empty. Paying there is impossible.
10. **Another machine.** From a phone on the same network, open
    `http://<this machine's LAN IP>:5173/payments-simulator`: 403, while the rest of the dev site
    still loads (see "The network boundary").

The browser spec `tests/browser/payments-simulator.spec.ts` walks steps 3 to 8 and fails if the
page loads any script or makes any request to another origin; it also opens two independent
browsers and posts from another origin and with no origin. The endpoint test
(`simulator-endpoint.pglite.test.ts`, next to the route) covers the same refusals without a
server, plus nonlocal peers, tunnels, the attempt limit and every closed surface. Run it against a dev server that has
the switch on: `PLAYWRIGHT_BASE_URL=http://localhost:5173 bunx playwright test payments-simulator`.
Without the switch it is skipped.

## What keeps it local

| Layer | Rule | Where |
|---|---|---|
| Build | `(dev)` routes answer 404 in any production build (`devRouteGuard`), and the endpoint answers 404 unless `import.meta.env.DEV`; the store's PGlite import sits behind that check, so a build carries no store | `src/hooks.server.ts`, the route's `+server.ts` |
| Surface switch | GET and POST answer 404 unless `PAYMENTS_SURFACE` is exactly `simulator` | `resolvePaymentsSurface` |
| Environment | any `VERCEL` value, or `VERCEL_ENV` `production` or `preview`, keeps it closed whatever the switch says | `resolvePaymentsSurface` |
| This machine only | GET and POST answer 403 unless the `Host` is `localhost`, `127.0.0.1` or `[::1]`, no proxy header is present (`Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Real-IP`, `CF-Connecting-IP`, `True-Client-IP`, `CDN-Loop`), and the TCP peer is loopback or a container gateway (see below) | `decideSimulatorAccess` |
| One browser, its own attempts | a server-issued session (32 random bytes, http-only, `SameSite=Strict`, path `/payments-simulator`) owns every attempt it starts; viewing, paying, declining, cancelling, redelivering, the retry that expires older attempts and the history list all check that ownership; a POST without a session the server issued answers 403, another browser's checkout answers 404; the form's request key is namespaced per session, so a copied key cannot reach another browser's attempt | `createSimulatorSessions`, the route's `+server.ts` |
| Same origin only | a POST whose `Origin` is missing or not the page's own answers 403 (the site-wide cross-site form check is off in dev, so the endpoint checks itself) | the route's `+server.ts` |
| No network | the simulator payment provider returns a local checkout address; events are built in process | `simulator-provider.ts`; its PGlite tests and the endpoint test stub `fetch` to fail |
| No client code | an endpoint, not a page: it renders a server-only component with `svelte/server` into plain HTML forms, so the build has no client route and no script for it; its Content-Security-Policy is `default-src 'none'` (inline style and same-origin forms only) | the route's `+server.ts`, `_components/ContributionSimulator.svelte` |

## The network boundary

The dev server listens on `0.0.0.0:5173` and compose publishes `5173:5173` on every host
interface, so phones on the LAN and `*.trycloudflare.com` tunnels keep reaching the rest of the dev
site. The simulator alone narrows that, inside the endpoint, so nothing else changes:

- **Host name.** A LAN visitor addresses the server by the machine's IP or name, a tunnel by its
  tunnel host: both answer 403 (`nonlocal_host`).
- **Proxy headers.** `cloudflared` and other reverse proxies add `X-Forwarded-For` or
  `CF-Connecting-IP`: 403 (`forwarded`) even though their connection comes from loopback.
- **TCP peer.** A LAN client that sends `Host: localhost` by hand is caught by its address: 403
  (`nonlocal_peer`). The peer is the socket address SvelteKit reports (`getClientAddress`).
  Loopback is always local. The container's default gateway, read once from `/proc/net/route`, is
  local too: rootful Podman (netavark) rewrites a connection from the host's own `localhost` to come
  from that gateway. Rootless Podman with pasta (the Podman 5 default) splices host loopback to
  container loopback, so it needs nothing extra.
- **Other setups.** If the refusal names a peer you know is your own machine (for example
  rootless Podman with slirp4netns and the rootless port forwarder, where forwarded connections come
  from an address inside the container), list it in `PAYMENTS_SIMULATOR_PEERS` (comma-separated
  addresses) and restart. On such a setup every forwarded client shares that address, so the
  `Host` and proxy-header checks are what stand between the LAN and the simulator; publishing the
  port as `127.0.0.1:5173:5173` closes that gap at the cost of LAN access to the whole dev site.

Owner check on maki (expected answers in brackets):

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173/payments-simulator              # [200]
curl -s -o /dev/null -w '%{http_code}\n' http://<maki LAN IP>:5173/payments-simulator           # [403]
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: localhost:5173' http://<maki LAN IP>:5173/payments-simulator  # from another LAN machine [403]
curl -s -o /dev/null -w '%{http_code}\n' http://<maki LAN IP>:5173/                            # [200: the rest of the dev site is unchanged]
```

The cloud check of the same rules (dev server in a container, peer `192.0.2.2` on `eth0`) is in
the #268 issue report; it is not a Podman run.

## Choices

- **In-memory store.** The page keeps attempts in an in-memory PGlite inside the dev server
  process instead of the local file the design review proposed: synthetic data leaves nothing
  behind, so no teardown step is needed. A restart starts empty.
- **Bounded.** At most 200 attempts per dev server process and 20 per browser session (429 past
  either); at most 50 browser sessions are kept, the oldest forgotten first. The history lists a
  session's last five attempts, read from the server, never from the cookie.
- **Decline keeps the attempt open**, as Stripe Checkout does: a decline sends no event. Cancel
  expires the attempt at once (Stripe would expire the session later).
- **Not listed** on `/showcases` (decision D3).

Simulation is not Stripe Sandbox evidence. Sandbox evidence comes from the Stripe adapter (#269)
and the owner's walkthrough (#270).
