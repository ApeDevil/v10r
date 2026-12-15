---
draft: true
---

# Payments: the local contribution simulator

A development-only page that runs a €10 contribution through the payment core (#267) with the
simulator payment provider: success, decline, cancel, retry and a repeated notification, offline,
with synthetic data. Built for PAY-03 (#268) of program #265. It never reaches Stripe, needs no
credential, and does not exist outside a developer machine.

## Run it

1. Start the dev server with the switch on: `PAYMENTS_SURFACE=simulator bun run dev` (locally:
   put `PAYMENTS_SURFACE=simulator` in the local `.env` and recreate the container with
   `podman compose up -d --force-recreate`, so the new `127.0.0.1:5174` publish exists). The dev
   server log then says `Payments simulator (this machine only): http://localhost:5174/payments-simulator`.
2. Open `http://localhost:5174/payments-simulator`. The ordinary dev port answers 403 for it.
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
    `http://<this machine's LAN IP>:5173/payments-simulator`: 403, and port 5174 does not answer
    at all, while the rest of the dev site still loads on 5173 (see "The network boundary").

The browser spec `tests/browser/payments-simulator.spec.ts` walks steps 3 to 8 and fails if the
page loads any script or makes any request to another origin; it also opens two independent
browsers and posts from another origin and with no origin. The endpoint test
(`simulator-endpoint.pglite.test.ts`, next to the route) covers the same refusals without a
server, plus requests that did not arrive on the simulator listener, nonlocal peers, tunnels, the
attempt limit (also with concurrent starts) and every closed surface. Run the spec against a dev
server that has the switch on: `PLAYWRIGHT_BASE_URL=http://localhost:5173 bunx playwright test
payments-simulator` (the simulator origin defaults to `http://localhost:5174`; set
`PAYMENTS_SIMULATOR_ORIGIN` for another). Without the switch it is skipped.

## What keeps it local

| Layer | Rule | Where |
|---|---|---|
| Build | `(dev)` routes answer 404 in any production build (`devRouteGuard`), and the endpoint answers 404 unless `import.meta.env.DEV`; the store's PGlite import sits behind that check, so a build carries no store | `src/hooks.server.ts`, the route's `+server.ts` |
| Surface switch | GET and POST answer 404 unless `PAYMENTS_SURFACE` is exactly `simulator` | `resolvePaymentsSurface` |
| Environment | any `VERCEL` value, or `VERCEL_ENV` `production` or `preview`, keeps it closed whatever the switch says | `resolvePaymentsSurface` |
| Simulator listener | GET and POST answer 403 unless the request arrived on the simulator's own socket (default `127.0.0.1:5174`); a connection to the ordinary dev port never qualifies, whatever its headers say; if the listener is not running, the simulator answers nobody | `scripts/dev/payments-simulator-listener.ts`, `arrivedOnSimulatorListener` |
| This machine only | GET and POST also answer 403 unless the `Host` is `localhost`, `127.0.0.1` or `[::1]`, no proxy header is present (`Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Real-IP`, `CF-Connecting-IP`, `True-Client-IP`, `CDN-Loop`), and the TCP peer is loopback or a container gateway (see below) | `decideSimulatorAccess` |
| One browser, its own attempts | a server-issued session (32 random bytes, http-only, `SameSite=Strict`, path `/payments-simulator`) owns every attempt it starts; viewing, paying, declining, cancelling, redelivering, the retry that expires older attempts and the history list all check that ownership; a POST without a session the server issued answers 403, another browser's checkout answers 404; the form's request key is namespaced per session, so a copied key cannot reach another browser's attempt | `createSimulatorSessions`, the route's `+server.ts` |
| Same origin only | a POST whose `Origin` is missing or not the page's own answers 403 (the site-wide cross-site form check is off in dev, so the endpoint checks itself) | the route's `+server.ts` |
| No network | the simulator payment provider returns a local checkout address; events are built in process | `simulator-provider.ts`; its PGlite tests and the endpoint test stub `fetch` to fail |
| No client code | an endpoint, not a page: it renders a server-only component with `svelte/server` into plain HTML forms, so the build has no client route and no script for it; its Content-Security-Policy is `default-src 'none'` (inline style and same-origin forms only) | the route's `+server.ts`, `_components/ContributionSimulator.svelte` |

## The network boundary

The dev server listens on `0.0.0.0:5173` and compose publishes `5173:5173` on every host
interface, so phones on the LAN and `*.trycloudflare.com` tunnels keep reaching the rest of the dev
site. That stays as it is. The simulator does not answer on that port at all: it has a listener of
its own, and compose publishes it only on the host's loopback.

- **Its own socket.** With `PAYMENTS_SURFACE=simulator`, the Vite plugin
  `scripts/dev/payments-simulator-listener.ts` opens a second socket (`PAYMENTS_SIMULATOR_LISTEN`,
  default `127.0.0.1:5174`) and hands its connections to the same dev server. For every request it
  first deletes any `x-payments-simulator-listener` header the client sent, then, only for a
  connection that came in on that socket, sets it to a secret made once per process. The endpoint
  compares that stamp in constant time (`arrivedOnSimulatorListener`). The decision rests on which
  socket accepted the TCP connection, not on an address or a header the client controls.
- **Loopback only.** Outside a container the socket binds `127.0.0.1`, so nothing but this
  machine can connect. In the container it must bind `0.0.0.0` to receive the forwarded connection
  (`compose.yaml` sets `PAYMENTS_SIMULATOR_LISTEN=0.0.0.0:5174`), and the publish
  `127.0.0.1:5174:5174` puts it only on the host's loopback. Rootful Podman (netavark), rootless
  Podman with pasta and with slirp4netns all honour the host address of a publish, so the LAN
  cannot reach 5174 however the container network rewrites source addresses.
- **Fails closed.** Without the switch no listener starts. If the port is taken the dev server logs
  `Payments simulator listener … not started` and the simulator answers 403 to everyone. A dev
  server started some other way (no Vite plugin) never stamps a request, so the same holds.
- **The earlier checks stay**, behind the listener: `Host` must be `localhost`, `127.0.0.1` or
  `[::1]` (`nonlocal_host`), no proxy header (`forwarded`), and the TCP peer must be loopback, the
  container's default gateway or a peer listed in `PAYMENTS_SIMULATOR_PEERS` (`nonlocal_peer`).
  None of them is the boundary any more; they catch a misconfigured listener address.
- **What remains.** Another container on the same Podman network can connect to the container's
  port 5174 directly (only `runtime-lab` exists, and it runs nothing that would). Anything already
  running on the host itself can reach the simulator, as it can any local dev tool. Setting
  `PAYMENTS_SIMULATOR_LISTEN` to `0.0.0.0` outside a container, or publishing 5174 on every
  interface, would undo the boundary; the `Host` and peer checks would still refuse a LAN client
  that does not forge both.

Evidence so far, and what only the owner can check:

| Check | Where | State |
|---|---|---|
| Listener rule, forged stamp, main-port refusal, Host/proxy/peer rules, two browsers, Origin, limits incl. concurrent starts, closed surfaces | `simulator-endpoint.pglite.test.ts`, `simulator-access.test.ts`, `simulator-sessions.test.ts` | automated, every `validate` |
| Real dev server, no container: 5174 on loopback answers, 5173 refuses the simulator (403) yet serves other pages to a nonlocal peer, 5174 refuses connections on the container's own address, port taken = simulator closed | #268 issue report (cloud, not Podman) | done once in the cloud |
| Browser spec against a dev server with the switch on | `tests/browser/payments-simulator.spec.ts` | run on demand |
| The `127.0.0.1:5174` publish on maki with Podman | the curl lines below | **owner, outstanding** |

Owner check on maki, after recreating the container with the switch on (expected answers in
brackets):

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5174/payments-simulator              # [200]
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:5173/payments-simulator              # [403: ordinary dev port]
curl -s -o /dev/null -w '%{http_code}\n' http://<maki LAN IP>:5173/                            # [200: the rest of the dev site is unchanged]
# from another machine on the LAN:
curl -s -o /dev/null -w '%{http_code}\n' -m 5 http://<maki LAN IP>:5174/payments-simulator     # [000: no connection]
curl -s -o /dev/null -w '%{http_code}\n' http://<maki LAN IP>:5173/payments-simulator          # [403]
podman port v10r                                                                               # [5174/tcp -> 127.0.0.1:5174]
```

## Choices

- **In-memory store.** The page keeps attempts in an in-memory PGlite inside the dev server
  process instead of the local file the design review proposed: synthetic data leaves nothing
  behind, so no teardown step is needed. A restart starts empty.
- **Bounded.** At most 200 attempts per dev server process and 20 per browser session (429 past
  either). A start reserves its slot before it awaits the store, so concurrent starts cannot pass
  the limit together; copies of one request key share one slot (the start stays idempotent), and a
  start that fails gives its session slot back while still counting toward the process bound. At
  most 50 browser sessions are kept, the oldest forgotten first. The history lists a
  session's last five attempts, read from the server, never from the cookie.
- **Decline keeps the attempt open**, as Stripe Checkout does: a decline sends no event. Cancel
  expires the attempt at once (Stripe would expire the session later).
- **Not listed** on `/showcases` (decision D3).

Simulation is not Stripe Sandbox evidence. Sandbox evidence comes from the Stripe adapter (#269)
and the owner's walkthrough (#270).
