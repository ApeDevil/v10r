# The lane model (anonymous · authenticated · bot)

## Status: active

Analytics is split into lanes that share no identifier and no join key. The separation is
the load-bearing design decision in the whole subsystem. A third lane — `bot_hits`, for
declared crawlers — carries **no identifier of any kind** and therefore sits outside the
identifier wall entirely; it is documented in the schema (`bot-hits.ts`) and on the admin
bots page. It is also the only lane whose writes do not reach Postgres on the request
path: a hit is classified and verified in the hook, pushed onto a Redis list, and flushed
in batches (`bot-hit-buffer.ts`). Crawlers arrive when no human is around, and a per-hit
INSERT was waking the database ~30 times a night for nothing else.

```
ANONYMOUS LANE                        AUTHENTICATED LANE
analytics.events                      analytics.user_events
analytics.sessions
  visitor_id = HMAC(key, ip:ua)         user_id → auth.user (CASCADE)
  keyed; key is rotatable               stable, identified
  no FK, no user reference              no visitor_id column, ever
  basis: Art 6(1)(a) consent            basis: Art 6(1)(a) consent
  ePrivacy: § 25(1) consent             ePrivacy: § 25(1) consent
  `analytics` tier gates every row      `analytics` tier gates every row
  retention 60 days                     retention 180 days, or immediate on erasure
  public routes only                    /account/* only
  NOT in collectUserData                IS in collectUserData, section `behavior`
```

Within the anonymous lane, sessions carry a **confirmation split**
(`human_confirmed_at`): a session only counts toward the headline "confirmed
visitors" once client-side JavaScript corroborated it — the confirm ping, a landing
ping, a journey batch or a telemetry batch, each sent only with consent. Everything else is reported as
"unconfirmed", which is where UA-spoofing crawler traffic lands (measured: 588 of
612 "visitors" in one production week). `ip_class` ranks that unconfirmed bucket
by connection origin (datacenter / iCloud-Relay / unknown) and must never become
an exclusion predicate — its false positives are VPN and Private Relay users.

## Why the wall exists

If a hashed visitor could be walked to a user id, the anonymous lane would stop being
anonymous. Concretely, it would:

- become reachable by an Art 15 access request and an Art 17 erasure, which it currently is
  not and is not built to be;
- invalidate the necessity and balancing analysis in
  [legitimate-interest.md](./legitimate-interest.md), which is argued on the premise that the
  lane's subjects are unidentified;
- turn a short-lived pseudonym into a durable profile, which is precisely the
  characteristic that separates "counting visits" from "tracking people" in reasonable
  expectations. The visitor hash is bounded by the 60-day retention window and by a
  rotatable key, not by daily rotation — daily rotation would make "unique visitors this
  month" unanswerable, which is the question the lane exists to answer.

Adding a join key between these tables is therefore **not a refactor — it is a change of
legal position**. `privacy/report.ts` says so in prose; `user-events.ts` enforces it in
schema; the erasure test in `privacy.pglite.test.ts` pins the consequence.

## Which lane claims a request

Decided in one place, `analytics/collect-policy.ts`, so the two collection paths cannot drift:

| Path | Lane | Note |
|---|---|---|
| `/`, `/blog/*`, `/showcases/*` … | anonymous | Public surfaces |
| `/account/*` | authenticated | Only when a session exists; `user_surface = account` |
| `/desk/*` | authenticated | Only when a session exists; `user_surface = desk`. Joined on 2026-09-18 so the desk's `command_invoked` events (the menu-review evidence) have a lane — page views ride along |
| `/admin/*` | neither | Operator's own usage — high volume, no insight |
| `/api/*`, `/_app/*`, `*.ico` | neither | Not pages |
| Bots, prefetch, prerender | neither | Not visitors |

A path is eligible for **exactly one** lane, and a prefix rule is a path-segment rule
(`/showcases/desk` claims `/showcases/desk/…`, never `/showcases/desktop`). Both the server hook and the two beacon
endpoints import the same predicates — they previously disagreed, and client-side navigations
into `/admin` and `/account` leaked into the anonymous lane as a result. The telemetry beacon
(`journey/collect`) splits one batch per event: a signed-in user's rows from a user-lane path
go to `analytics.user_events`; the rest take the anonymous gates. Both lanes need the
`analytics` tier, so a consent withdrawal drops every queued event.

**Page data (`__data.json`).** A client-side navigation fetches the target page's data with
`Sec-Fetch-Mode: cors`, which the header-shape prefilter reads as "not a browser navigation".
The bot lane therefore exempts data requests unless the User-Agent declares a bot — before
that exemption every human click was a bot hit. The authenticated lane, which has no
pageview beacon, counts **one page view per page arrived at**: the document request, or a
data request whose `Referer` names a different page (`isSamePageDataReload`). A page
refetching its own data — the hydration fetch of an `ssr = false` page such as the desk,
`invalidate()`, a form action's refresh — is not a new view. Hover preloading still counts a
target the user may not open; nothing in the request distinguishes it.

## The ePrivacy question

ePrivacy Art 5(3) / **TDDDG §25** gates *access to terminal equipment*, independently of
whether GDPR is satisfied. Since RPA2-02 (#197) every analytics signal that needs the browser's
help waits for the `analytics` tier:

- **The session cookie** writes to the device and is not strictly necessary. Below the tier it
  is never set, and an existing one is actively deleted.
- **The confirm, landing, journey and telemetry requests** are sent by our script. EDPB
  Guidelines 2/2023 ¶33 treats a request a script instructs the browser to send as "access",
  and no documented exemption covers them (RPA-04 assessment, D1). The client does not send
  them below the tier and the endpoints refuse them there.
- **Below the tier**, a page the server renders increments one counter per (UTC day, route,
  country) in `analytics.page_request_counts`. No visitor hash is computed for it, nothing is
  stored per visitor, and a page served as a file is not counted at all. It reads only headers
  the browser sent anyway. Whether even that engages Art 5(3) is the contested "narrow
  reading" (EDPB ¶43, ¶55), now carrying no identifier.

**The rule that remains:** never add a signal to the visitor hash. Screen size, timezone,
canvas, fonts, `hardwareConcurrency` — each would turn the consented hash into a fingerprint.
**`ip_class`** is a transient comparison, not stored data about the device: the connection
address is checked once against published ranges inside the session INSERT and never written.

If a legal review answers D1 in favour of a consent-free counting ping (§ 25(2) Nr. 2 TDDDG),
re-enabling one is a policy decision with its own `/privacy` text, not a code default.

## Why the authenticated lane needs consent too

An account is not consent. The auth cookie is strictly necessary under **TDDDG §25(2) Nr.2**
for the service the user asked for; it does not cover a script reading page and device state
for product analytics (DSK OH Digitale Dienste Rn. 24, EDPB ¶33), and page views for product
improvement are not necessary to perform the contract (EDPB Guidelines 2/2019). So the hook
writes a signed-in page view, and the collect endpoint a signed-in event, only at the
`analytics` tier, and the account works the same without it.

The hard stop is **Art 22**: nothing derived from this lane may drive a solely automated
decision producing legal or similarly significant effects for the user. Aggregate product
analytics — cohorts, retention, funnels, which screens get used — is fine. Automated account
restriction, materially consequential personalisation, or scoring is not.

## Related

- [legitimate-interest.md](./legitimate-interest.md) — the Art 6(1)(f) assessment
- [dpia-screening.md](./dpia-screening.md) — Art 35 screening
- [activation.md](./activation.md) — collector wiring
- [../../stack/capabilities/gdpr.md](../../stack/capabilities/gdpr.md) — data-subject rights
