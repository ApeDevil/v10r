# Privacy and measurement semantics — assessment for RPA-04 (#167)

## Status: engineering assessment, 12 December 2026

This is an engineering assessment of the analytics data flows as the code stands on `main`
at `54d574a`. It is **not legal advice and not a legal certification.** Every point that needs
a lawyer's or the owner's decision is listed in [§ 7](#7-decisions-for-the-owner-and-legal-review)
and is not decided here. Nothing in runtime, schema or production changed for this report.

Evidence labels used below:

- **code** — read in the repository at `54d574a`;
- **config** — read-only account metadata, read on 12 Dec 2026 (regions, plans);
- **source** — a legal or regulatory text, listed in [§ 9](#9-sources);
- **assumption** — not verified; says what would verify it.

It builds on [two-lane-model.md](./two-lane-model.md),
[legitimate-interest.md](./legitimate-interest.md), [dpia-screening.md](./dpia-screening.md),
[activation.md](./activation.md) and the #164 census
([cost-attribution-census.md](./cost-attribution-census.md)). It does not repeat them; it
corrects them where they drifted ([§ 6](#6-drift-between-code-docs-and-the-binding-policy)).

## 1. The questions and the short answers

| Question | Short answer |
|---|---|
| Is the anonymous lane anonymous? | **No.** Pseudonymous personal data for us, because we hold IP and User-Agent before hashing (CJEU *EDPS v SRB*). Cookieless is not anonymous, and a hash is not anonymisation. |
| Does the consent-free counting touch the terminal (§ 25 TDDDG)? | **Two different answers.** Reading headers on a request the browser sent anyway is the contested "narrow reading" the docs already hold. The **landing and confirm pings are different**: our own JavaScript instructs the browser to send a request, which EDPB Guidelines 2/2023 ¶33 treat as access. That makes them the strongest § 25 exposure in the subsystem (D1). |
| Is reach measurement exempt from consent in Germany? | Not per se. DSK OH Digitale Dienste Rn. 77–78: visitor measurement is not part of the base service, and "unbedingt erforderlich" means technical necessity. The EU Digital Omnibus audience-measurement exemption is a proposal, not law, and is not relied on. |
| Does an account mean tracking is allowed? | **No.** The authenticated lane records page views of signed-in users without a consent tier and without an objection route (D3). Account, entitlement and analytics consent are independent. |
| Can a visitor exercise Art 15/17 on the anonymous lane? | The code says no re-identification path exists, but `/showcases/analytics/my-data` recomputes the visitor's own hash from their connection. Art 11(2) then applies (D4). |
| What should the minimum be? | Aggregate counters without an identifier for everyone; detail only with consent; unconfirmed traffic as counts, not rows ([§ 5](#5-the-minimal-model-proposed-for-rpa-05)). |

## 2. Data-flow map

Every flow that touches a visitor, a signed-in user or the operator in the analytics and
adjacent security paths (**code** unless marked). "§ 25" is the terminal-equipment question,
"Art 6" the GDPR basis the code or docs claim.

| # | Flow | Trigger | Data | Stored where, how long | Art 6 claimed | § 25 | Gate |
|---|---|---|---|---|---|---|---|
| F1 | Server pageview hook (`collector.hook.ts`) | function-rendered public GET that passes `isBrowserNavigation` | keyed visitor hash of `ip:ua`, path (no query), templated route, country, consent tier; referrer origin + device/browser family only at `analytics` | `analytics.events` + `analytics.sessions`, 60 d; `ip_class` computed in the INSERT, IP not stored | 6(1)(f), LIA | headers the browser sent anyway: contested, narrow reading held | dev gate, bot/prefetch filter, 120/min per IP |
| F2 | Landing ping (`landing-ping.ts` → `journey/landing`) | **our script** on a page served as a file, at min(1.5 s, first input) | same as F1, page path from `Referer`; also sets confirmation | as F1 | 6(1)(f) | **script-instructed send** (EDPB ¶33): stronger exposure, D1 | none below `analytics`; 30/min per IP |
| F3 | Confirm ping (`confirm-ping.ts` → `journey/confirm`) | our script on a rendered page | constant HMAC token bound to the visitor hash; IP, UA | `sessions.human_confirmed_at` | 6(1)(f) | **script-instructed send**, D1 | none below `analytics` |
| F4 | Journey beacon (`journey-beacon.ts`) | client navigation, `pagehide` | event id, path, referrer, timestamps | `analytics.events`, 60 d | 6(1)(a) | consent | `analytics` tier, cookie session |
| F5 | Telemetry (`telemetry.ts` → `journey/collect`) | client signals | Web Vitals + attribution, engaged time, scroll, rage/dead clicks, error message | anonymous rows: `events` 60 d (consent); user-lane rows: `user_events` 180 d (**no consent check**) | (a) / (b)+(f) | consent for anonymous rows; none for user-lane rows, D3 | per-row lane split |
| F6 | Session cookie `_v10r_sid` | F1/F2 at `analytics` | random id, 30 min sliding | device | (a) | consent, § 25(1) | deleted below `analytics` |
| F7 | Consent cookie + `analytics.consent_events` | banner choice | tier before/after, keyed visitor hash, keyed UA hash | cookie on device; rows 395 d | 7(1) evidence | cookie: § 25(2) Nr. 2 | 10/h per IP |
| F8 | Vercel Web Analytics (`vercel.ts`) | consented page views | page URL, coarse geo, Vercel's own 24 h hash | Vercel | (a) | consent | injected only after consent, `beforeSend` re-check |
| F9 | Bot lane (`bot-hit-buffer.ts`) | non-browser-shaped or declared-bot request on a rendered route | family, category, verification, route, path, status; IP used for range test only | Upstash list → `analytics.bot_hits`, 180 d; no identifier | 6(1)(f) where any personal data | none (nothing on the device) | quota-bound, see census § 5 |
| F10 | Rate-limit keys (`http/rate-limit.ts`) | every limited endpoint, F1–F5 included | **raw IP** (IPv6 /64) in the Redis key | Upstash, key TTL **2 × window + 1 s** (library code: `@upstash/ratelimit` 2.0.8 sliding window); per-instance memory when Upstash is down | 6(1)(f) security | none | — |
| F11 | Authenticated lane (`collector.hook.ts` → `user-events.ts`) | signed-in GET on `/account/*`, `/desk/*` | user id, surface, route, path, `command_invoked` labels | `analytics.user_events`, 180 d, cascades on erasure; in the Art 15 export | (b) + (f) | auth cookie is § 25(2) Nr. 2 | **no consent, no objection route**, D3 |
| F12 | Admin audit log | admin actions | actor id + email, target, detail, IP | `admin.audit_log`, 365 d | 6(1)(f) security/accountability | — | admin only |
| F13 | Auth sessions (Better Auth) | sign-in | session IP and UA | `auth.session` until expiry/sign-out | (b)/(f) | § 25(2) Nr. 2 | — |
| F14 | Abuse log (`abuse/audit.ts`) | blocked request | route, IP, user id, UA | Vercel runtime logs (≈1 day on this plan, census § 8) | 6(1)(f) security | — | — |
| F15 | "My data" showcase | visitor opens the page | recomputes the visitor's hash, shows masked IP, UA | not stored, `no-store` | — | — | Art 11(2) consequence, D4 |
| F16 | Hosting (Vercel platform) | every request | IP, time, URL, UA | Vercel | 6(1)(f) | — | — |

Out of scope, as before: MCP usage telemetry (`mcp.call_log`, its own IP+UA-derived daily key),
documented in [../architecture/hosted-mcp.md](../architecture/hosted-mcp.md).

**Processors and regions (config, 12 Dec 2026).** Functions run in `fra1` (`vite.config.ts`
adapter `regions`); Neon project `v10r` is `aws-eu-central-1`; Upstash database `v10r` is a free
database with its only member in `eu-central-1`. Vercel's CDN edge is global. All three
providers are US companies; the binding policy names the EU-U.S. Data Privacy Framework where
certified and SCCs otherwise (Art 45/46). Data residency in the EU does not remove the transfer
question for the US parent; whether each provider's current DPF certification and DPA are in
place is an operational check the code cannot make (D7).

## 3. Legal position, question by question

### 3.1 Identifiability

The visitor hash is `HMAC-SHA256(subkey, ip:ua)` truncated to 128 bits (`consent.ts`), the key
derived from `BETTER_AUTH_SECRET` unless `ANALYTICS_VISITOR_SALT` overrides it (`subkey.ts`).
From our position it is pseudonymous: we receive IP and UA on every request and can recompute
the hash at will, which the "my data" page does (F15). GDPR applies in full (Art 4(5); *EDPS v
SRB*). Two consequences the current docs understate:

- **"Rotatable key" is a capability, not a practice.** No rotation procedure exists. Whether
  production sets `ANALYTICS_VISITOR_SALT` was not read (environment values are not inspected);
  without it, the key changes only when the auth secret does. The LIA's balancing leans on
  rotation (assumption until the owner confirms, D6).
- **The hash changes with the connection.** A phone moving between networks becomes several
  "visitors"; a household behind one NAT with one browser build becomes one. Uniqueness is a
  property of (IP, UA) pairs, not people ([§ 4](#4-metric-definitions)).

### 3.2 Terminal access — § 25 TDDDG / Art 5(3) ePrivacy

§ 25 is a separate gate from GDPR, and it applies whether or not the data is personal
(DSK OH Rn. 21: "technikneutral"). There are three techniques in the subsystem, and they are
not equally exposed:

1. **Reading headers the browser sends anyway (F1).** EDPB Guidelines 2/2023 ¶43 say relying on
   protocol data such as the User-Agent "can lead to" Art 5(3) applying, in the context of
   fingerprinting; ¶55 brings IP addresses into scope when they originate from the user's
   terminal (IPv6, a static router address). The narrow reading in
   [two-lane-model.md](./two-lane-model.md#the-eprivacy-question) remains a defensible,
   risk-managed position, not a settled one. Its condition stays: no added entropy.
2. **Our script instructing the browser to send (F2, F3).** EDPB ¶33: JavaScript that has the
   browser send requests carrying targeted information "clearly falls within the scope" of
   Art 5(3); ¶47–51 apply the same to pixels. The landing ping's information is the page path
   (in `Referer`), the connection's IP and UA, and — for F3 — a token minted for this device.
   The docs justify both pings with the DSK's "einfaches Zählpixel" (OH Digitale Dienste Rn. 88).
   That passage was **not re-read verbatim** in this pass (the cover, Rn. 1–85 were); Rn. 77–79,
   which were read, say visitor measurement is not per se part of the base service and that
   "unbedingt erforderlich" is technical necessity, not business need. An applicable § 25 does
   not by itself mean consent is required (EDPB ¶56): the question is whether the § 25(2) Nr. 2
   exemption covers a first-party counting ping that reads nothing else. That is a legal
   judgement this assessment cannot make, and since static delivery (7 Dec) **F2 is now the
   only way a file page is counted at all**, so the answer decides what can be measured
   without consent (D1).
3. **Device storage (F6, F7).** Unchanged: the session cookie needs consent and is deleted
   without it; the consent cookie is necessary to store the choice.
4. **Client telemetry for signed-in users (F5, user-lane rows).** `telemetry.ts` loads Web
   Vitals with attribution and records engagement, scroll and click signals on `/account` and
   desk paths without consent, on the reasoning that the auth cookie is exempt under
   § 25(2) Nr. 2 ([two-lane-model.md](./two-lane-model.md#why-the-authenticated-lane-needs-no-consent-tier)).
   That exemption covers reading the auth cookie for the service the user asked for. It does
   not obviously cover a separate script reading page and device state and sending it for
   product analytics, which is the active-reading case of DSK Rn. 24 and EDPB ¶33. This joins
   D3.

The **EU Digital Omnibus** (COM(2025) 837, procedure 2025/0360(COD)) proposes a consent
exemption for aggregated audience measurement by the controller for its own use. On the
latest status found (secondary reports to 30 Oct 2026) it is not adopted, the Council and
Parliament texts differ on that exemption, and Art 5(3) / § 25 apply today. A design should be
compatible with its likely shape (aggregate, own use, no sharing) without depending on it.

### 3.3 GDPR basis

- **Anonymous lane, below consent: Art 6(1)(f).** The LIA's three limbs still hold for
  pageview counting. Its necessity row for the keyed visitor hash rests on "unique visitors
  over 30 days" being needed; [§ 5](#5-the-minimal-model-proposed-for-rpa-05) questions the
  decision value of that number for this site.
- **Detail: Art 6(1)(a).** Session cookie, referrer, device/browser, journeys, telemetry,
  Vercel Web Analytics. Withdrawal works per request and drops queued client events.
- **Authenticated lane: claimed Art 6(1)(b) + (f).** Page views for product improvement are
  generally not *necessary* for performing the contract (EDPB Guidelines 2/2019, section on
  service improvement), so (b) carries little weight here and the lane rests on (f). An
  (f) basis carries an Art 21 objection right, and the lane has no objection mechanism: the
  hook writes for every signed-in request regardless of the consent tier (F11). That also
  contradicts the program constraint that an account is not consent (D3).

### 3.4 Rights: access, erasure, objection

- User lane: in the Art 15 export and erased by FK cascade (`privacy/report.ts`,
  `privacy/mutations.ts`). Correct.
- Anonymous lane: excluded from access and erasure on the argument that no re-identification
  path exists. Art 11(1) does let a controller decline to acquire extra data to identify. But
  Art 11(2) restores Arts 15–20 when the data subject supplies information enabling
  identification, and here the requester's own connection *is* that information: the "my
  data" page already derives the exact key. The defensible options are to honour such
  requests (look up and delete the rows for the recomputed hash, which needs no new data) or
  to remove the per-visitor key so there is nothing to find (D4).
- Objection: rejecting the banner stops the detail (F4–F8) but not F1–F3 or F11 (D1, D3).

### 3.5 Consent evidence

`consent_events` keeps the visitor hash and a keyed UA hash for 395 days, more than six times
the 60 days of the events it governs. Its evidential value is weak: the hash changes with the
IP, so a row cannot show that *this* person consented, only that some connection did. What
Art 7(1) needs to demonstrate is the mechanism, the text shown and the choice recorded. A
record of (timestamp, tier before, tier after, banner version) without any visitor key would
demonstrate the same and stop the pseudonym outliving its lane (D5).

### 3.6 Retention

`retention/schedule.ts` is the single authority: events/sessions 60 d, user events 180 d,
consent 395 d, bot hits 180 d, daily aggregates 365 d, admin audit 365 d. Aggregates carry no
row identifier. Two notes: the 60-day raw window is what the 30/90-day dashboard ranges need,
so a shorter raw window and longer aggregates go together ([§ 5](#5-the-minimal-model-proposed-for-rpa-05));
and the rate-limit keys (F10) are a retention too, see [§ 6](#6-drift-between-code-docs-and-the-binding-policy).

### 3.7 Separation of security and audit purposes

F10, F12, F13 and F14 process IPs and UAs for security and accountability under Art 6(1)(f)
and Art 32. They are necessary, separate purposes and stay outside the analytics model. The
rule to keep: **no analytics flow reads them, and they never read analytics data** — no join
from `admin.audit_log` or `auth.session` to `analytics.*`, no analytics metric computed from
limiter state or abuse logs. Today no code does either (code). The confirm token's subkey and
the visitor key are distinct purposes of `deriveSubkey`, which keeps the derivations separate.

## 4. Metric definitions

What each number means, so #168 can preserve it and #169 can label it.

| Metric | Definition | Denominator / window | Coverage and limits |
|---|---|---|---|
| Function page requests | browser-shaped GETs a function rendered (F1 rows, confirmed or not) | per UTC day | a **request** count, not audience; ~100k in 30 days, mostly automated (census D5) |
| File page views | landing pings recorded (F2) | per UTC day | only clients that ran our script; no-JS readers, blocked pings and limiter refusals are invisible |
| Confirmed session | a session with `human_confirmed_at` set by F2, F3, F4 or F5 | sessions started in the range (UTC) | proves a script ran, **not that a human is present**; headless browsers confirm; consent-free |
| Confirmed visitor | distinct visitor hash with ≥ 1 confirmed session | distinct over the chosen range, up to 90 d | a (IP, UA) pair; overcounts mobile users, undercounts shared NAT + identical browser; changes if the key changes |
| Unconfirmed | sessions never confirmed | same | ranked by `ip_class` (datacenter / relay / unknown), never excluded on it |
| Consent coverage | confirmed sessions at `analytics` tier ÷ confirmed sessions | same range | neutral label; the 39 % screenshot figure needs this exact definition before it is compared to anything |
| Engaged time, bounce | from `engagement` events | consented sessions only | bounce = single-page session under 10 s engaged; not defined for non-consenters |
| Vercel Web Analytics page views/visitors | Vercel's own counting | Vercel's dashboard window and time zone (assumption: not verified here) | consented visitors only, a 24 h hash, more often blocked than first-party pings; a cross-check, not a denominator |
| Bot hits | non-browser-shaped requests on rendered routes | per UTC day | **rendered routes only** since static delivery; stale while the Upstash quota is exhausted (census § 5) |

Time zone: every first-party day is UTC. The cookieless session id rotates at UTC midnight,
the dashboards bucket `AT TIME ZONE 'UTC'`, and the rollup casts the day with `::date`, which
relies on the database session's `TimeZone` being UTC (Neon's default; not pinned in the
query — a #168 hardening item). Vercel's dashboard is not known to use UTC, so day-level
comparisons with it need the zone declared (#169: [measure-comparison.md](./measure-comparison.md)).

## 5. The minimal model, proposed for RPA-05

Goal: the least data that still answers the decisions this site makes — which pages are read,
which are slow, where people get stuck, how much is automated, and what a page costs.

| Layer | Who | Collected | Not collected | Storage |
|---|---|---|---|---|
| **A. Aggregate, no identifier** | everyone, no consent | page views per (UTC day, templated route, delivery kind file/rendered, confirmed yes/no, country) | visitor hash, session id, path beyond the route, referrer, device | counters, flushed in batches |
| **B. Consented detail** | `analytics` tier | today's F4–F8 detail (sessions, journeys, Web Vitals, engagement), unchanged | — | rows, 60 d |
| **C. Machines** | bot lane | (day/hour, family, category, verification, route, status) counts | path beyond the route except for agent surfaces | counters, 180 d |
| **D. Signed-in** | user lane | aggregate route counts by surface; `command_invoked` only where its consumer needs it | per-user page-view rows by default | per D3 |

What layer A loses, stated so it can be chosen rather than discovered:

| Lost below consent | Why it may be acceptable |
|---|---|
| unique visitors over days | a (IP, UA) count is a weak proxy for people; the site's decisions are about pages, not people |
| sessions, entry/exit, bounce | already undefined or unreliable without consent (bounce needs engagement events) |
| per-visitor confirmation | replaced by a per-route confirmed counter: the confirm token can still be verified, then only a counter is incremented |
| erasure/access duties for the lane | nothing per person is stored, so Art 11/15/17 questions (D4) largely disappear |

Two alternatives, if the owner wants "unique visitors" below consent: (i) keep the keyed hash
but only inside one UTC day (the cookieless session construction already is one), giving daily
uniques and no cross-day linkage; (ii) keep today's 60-day hash and accept D4 by honouring
recomputed-hash requests. Both keep an identifier; (i) keeps it for a day.

Layer A's collection method depends on D1. If the counting ping is accepted as § 25-exempt,
file pages are counted by a ping that increments a counter. If it is not, file pages are
counted only for consented visitors, and the Atlas-style rendered requests become the only
consent-free signal — which C1 (#166) is about to remove. That is why D1 is the gating
decision for #168.

## 6. Drift between code, docs and the binding policy

Found while mapping. Documentation drift is corrected in this change where it is in this
directory; code comments and the binding `/privacy` text are runtime surfaces and are left
for the owner and #168 (no runtime change in this piece).

| Where | Says | Code does | Fixed here? |
|---|---|---|---|
| `/privacy` § 4 (de/en/ru) | "Bots werden vor dem Speichern herausgefiltert" | browser-shaped crawlers are stored as unconfirmed rows (~100k in 30 days) | **text in #197**, pending owner approval (D2) |
| `/privacy` § 11 | IP held "höchstens 60 Sekunden" in Upstash | key TTL 2 × window + 1 s: ~2 min for the analytics limiters, ~2 h for the hourly IP limiters (consent, comments), in process memory during an outage | **text in #197**, pending owner approval (D2) |
| `/privacy` § 4 | statistics without consent, no mention of a script | file pages are counted only by a script-sent ping (F2) | **code and text in #197**: no ping below consent |
| [legitimate-interest.md](./legitimate-interest.md) header | keyed by `SHA256(ip:ua)` | `HMAC-SHA256(key, ip:ua)` | **yes** |
| [dpia-screening.md](./dpia-screening.md) score note | partial criterion "mitigated by daily rotation" | the visitor hash does not rotate daily | **yes** |
| `retention/schedule.ts` comment | anonymous lane "collected under consent" | collected without consent under 6(1)(f) | **yes, in #168** |
| `schema/analytics/user-events.ts` docblock | `visitor_id = SHA256(ip:ua)` | HMAC | **yes, in #168** |
| `analytics/vercel.ts` docblock | first-party `visitor_id` "we can honour an erasure request against" | erasure deliberately excludes the anonymous lane | **yes, in #197** |

## 7. Decisions for the owner and legal review

Each has a recommendation; none is decided here.

| # | Decision | Recommendation | Who |
|---|---|---|---|
| D1 | Are the consent-free landing and confirm pings covered by § 25(2) Nr. 2? | Treat as **unresolved legal risk**. Ask for a legal view, and design #168 so the answer is a switch: counters work both with and without the ping. | legal review + owner |
| D2 | Correct the `/privacy` text (bots stored as unconfirmed; real limiter key lifetimes; the counting script) | Correct it in the same change that alters collection (#168), so the policy describes the new model, not the old one | owner (policy text is his to approve) |
| D3 | Signed-in page views and client telemetry without consent or objection | Stop per-user page-view rows by default; gate signed-in client telemetry on the same `analytics` consent as everyone else; keep aggregate route counts, and `command_invoked` behind a stated purpose with an opt-out in account settings | owner; legal check of the (f) basis and of § 25 for the telemetry script |
| D4 | Art 11(2) and the anonymous lane | Prefer removing the cross-day visitor key below consent (layer A). Until then, answer an access/erasure request by recomputing the requester's hash | owner; legal review — **implemented differently in #198 (§ 11): no key below consent; rights by the session cookie, not a recomputed hash** |
| D5 | Consent evidence keyed by a visitor hash for 395 days | Record the choice without a visitor key (time, tiers, banner version) | owner; legal check of Art 7(1) sufficiency — **implemented in #198; legal check still open** |
| D6 | Visitor key rotation | Either set and rotate `ANALYTICS_VISITOR_SALT` on a stated cadence, or drop "rotatable key" from the LIA's balancing | owner (environment) — **replaced in #198 by a per-day salt that is deleted** |
| D7 | Processor paperwork | Confirm current DPAs and DPF/SCC status for Vercel, Neon, Upstash; the code cannot | owner |

## 8. Scope for RPA-05 (#168), and assumptions to reconcile

**In scope for #168**, following [§ 5](#5-the-minimal-model-proposed-for-rpa-05) and census C7/C10:

1. Layer A counters for non-consented traffic (route × UTC day × delivery kind × confirmed ×
   country), batched through the existing buffer pattern; rows only for consented sessions.
2. Unconfirmed browser-shaped renders as counters, not an event row and a session upsert each
   (C10). Equivalence for consented numbers; coverage stated for the rest.
3. Bot lane as time-bucketed counts; agent surfaces keep their paths.
4. One confirmation per session instead of three (census D3), still idempotent.
5. Pin the rollup's day to UTC.
6. The code comments in § 6, and the `/privacy` text once D2 is approved.
7. Behind decisions: D1 decides the file-page counting method; D3 and D5 decide the user-lane
   and consent-record changes. If they are still open when #168 starts, it implements layer A
   so that both D1 answers work, and leaves D3/D5 as separate candidates.

**Not in #168:** joining lanes, any new identifier or fingerprinting signal, paid ingestion,
production migrations or deletions.

**Assumptions about pieces still running** (#168 reconciles them before implementing):

- #165 (entitlement): any allowance is keyed by account or by a per-instance IP bucket for
  abuse control, **never** by an analytics identifier, and never conditioned on analytics
  consent. If #165 introduces a new IP- or account-keyed store, it is a security/entitlement
  purpose (§ 3.7) and stays outside the analytics model.
- #166 (delivery): C1 makes `/ontology` on phones a file page, so its views move from F1 to F2.
  Fewer function renders means fewer unconfirmed rows; it also makes D1 matter more, because
  more traffic becomes countable only through the ping.

## 9. Sources

Primary legal texts and guidance (read for this assessment unless marked):

- GDPR, Regulation (EU) 2016/679 — Arts 4(5), 5, 6, 7(1), 11, 13, 15, 17, 21, 25, 28, 32, 35,
  45–46. EUR-Lex CELEX 32016R0679.
- ePrivacy Directive 2002/58/EC, Art 5(3); TDDDG § 25 (Telekommunikation-Digitale-Dienste-
  Datenschutz-Gesetz).
- EDPB, *Guidelines 2/2023 on Technical Scope of Art. 5(3) of ePrivacy Directive*, version 2.0,
  adopted 7 October 2024 — ¶¶ 33, 43, 47–51, 55–56 (read).
- DSK, *Orientierungshilfe der Aufsichtsbehörden für Anbieter:innen von digitalen Diensten*,
  version 1.2, November 2024 — Rn. 21, 24, 66, 77–79 (read verbatim); Rn. 88 as cited by the
  existing docs (**not re-verified in this pass**).
- CJEU, C‑413/23 P *EDPS v SRB*, 4 September 2025 — relative identifiability (as already
  relied on in [legitimate-interest.md](./legitimate-interest.md); not re-read).
- EDPB, *Guidelines 1/2024 on legitimate interest* (adopted 8 October 2024) — the three-limb
  test (as in the LIA; not re-read).
- EDPB, *Guidelines 2/2019 on Art 6(1)(b) in the context of online services* — service
  improvement is generally not necessary for the contract (not re-read in this pass).
- Art 29 WP, *Opinion 9/2014 on device fingerprinting*.
- European Commission, *Digital Omnibus* proposal COM(2025) 837, procedure 2025/0360(COD) —
  status from secondary reports dated May–October 2026 (cookiecrumbs.eu 5 Oct, feinwerk.io
  7 Oct, arktis.so 30 Oct); they disagree on the Council's position; not adopted on any of
  them. To confirm against the EP Legislative Observatory before relying on it.

Repository and account evidence: `main` at `54d574a`; `@upstash/ratelimit` 2.0.8 sliding-window
script (`PEXPIRE … window * 2 + 1000`); Vercel project, Neon project and Upstash database
metadata read on 12 December 2026.

## 10. RPA2-02 (#197): conservative defaults implemented

D1 and D3 stay legal questions; #197 implemented the conservative answer to both, so nothing
waits on them. Policy text is the owner's to approve (D2) and ships in the same change.

| Flow | Before | After #197 | Enforced by |
|---|---|---|---|
| F2 landing ping, F3 confirm ping | sent at every tier | sent only at `analytics`; endpoints answer 204 below it; no confirm token or visitor hash is computed below it | `confirm-ping.ts`, `landing-ping.ts`, `+layout.server.ts`, `journey/{confirm,landing}`; PGlite tests |
| F4 journey beacon | sent at every tier, refused by the server | queued and sent only at `analytics` | `journey-beacon.ts` |
| F5 telemetry, user-lane rows | no consent check | `analytics` tier for every event, signed-in or not | `telemetry.ts`, `journey/collect` |
| F11 signed-in page views | no consent check | `analytics` tier | `collector.hook.ts`; PGlite test "an account is not consent" |
| Rendered page below consent | counter (#168) | unchanged: one counter per (UTC day, route, country), no identifier | `page-request-buffer.ts` |
| Page served as a file below consent | counted by the landing ping | not counted | accepted coverage loss |

**Kept, with purpose:** the page-request counter and the bot lane (aggregate, no identifier,
Art 6(1)(f)); F10, F12–F14 (security and accountability, § 3.7); F7 consent records (Art 7(1),
D5 still open). Nothing here conditions functionality or entitlement on analytics consent.

**Vercel Web Analytics (F8): retained.** Its one purpose is an independent cross-check of the
consented first-party count ([measure-comparison.md](./measure-comparison.md)), and after #197
both cover the same cohort. Its coverage label: consented visitors only, more often blocked
than first-party requests, a 24-hour visitor. Disabling it would remove the only comparison
outside our own pipeline without reducing what a non-consenting visitor sends (nothing).

**Measurement consequences.** Every confirmed session is now a consented one. "Consent coverage"
(consented ÷ confirmed sessions) therefore tends to 100 % as rows from before #197 leave the
60-day window, and should be retired or redefined then. Pages served as files are invisible
below consent; rendered pages remain counted.

**Still open for the owner or legal review:** D1 (a positive answer would allow re-enabling a
consent-free counting ping, with its own policy text), D7. D4–D6 were taken up by #198 (§ 11). `db/analytics/seed.ts`
still describes the consent-free ping in a comment; it is a protected path and only seeds
synthetic data.

## 11. RPA2-02b (#198): identifiers, rights, retention

#198 resolves D4–D6 in code where that needs no owner or legal decision and bounds the rest.
Evidence: **code** on the #198 branch, PGlite tests named below. No production data, schema,
secret or deployment was touched; the schema change is additive plus one `DROP NOT NULL` and
waits for the owner (O1).

### 11.1 Identifiers after #198

| Identifier | Who | Construction | Links | Lives |
|---|---|---|---|---|
| Visitor id (`events`, `sessions`) | `analytics` tier only | `HMAC(day key, ip:ua)`, day key `HMAC(subkey, salt of the UTC day)`, prefix `v2_` | rows of one UTC day, never two | rows 60 d; the salt until the first consented request of the next day, at most 1 d by the sweep |
| Day salt (`analytics.visitor_day_salts`) | — | 32 random bytes per UTC day | nothing by itself (the subkey is not in the database) | see above |
| Session cookie `_v10r_sid` | `analytics` tier only | random, 30 min sliding, `httpOnly` | the page views of one visit | device; row 60 d |
| Confirm token | `analytics` tier only | `HMAC(confirm subkey, issuedAt:ip:ua)`, stored nowhere | nothing stored | 10 min |
| Consent record | every tier | time, action, tier before and after — **no visitor key, no UA hash** | nothing | 395 d |
| Cookieless session id (debug pairing only) | operator's own paired phone | `hash(visitor id, UTC day)` | one day | as sessions |

Below consent nothing per person is formed or stored for analytics: a rendered page is a
counter (#168/#197), a page served as a file is not counted. A hash stays pseudonymous while
anyone holds its key; § 11.3 says when that stops being true, not that it never was.

What changed in code: `analytics/visitor.ts` (day key, cached per instance and day),
`db/analytics/visitor-day-salts.ts` (claim the day's salt; the creating call deletes earlier
days), `jobs/analytics-cleanup.ts` (sweep, rule `visitor-day-salts`), `analytics/confirm-token.ts`
(bound to the connection, so rendering a page never reads the salt), `api/consent` (records
without a key). Tests: `analytics.pglite.test.ts` "deriveVisitorId — one key per UTC day …"
(same day agrees across instances, the next day differs, earlier salts deleted on creation,
a swept salt cannot be recomputed, the sweep), `privacy/analytics-session.pglite.test.ts`.

### 11.2 Rights paths

| Right | Below consent (counters, bot lane) | Consented anonymous lane | Signed-in lane |
|---|---|---|---|
| Access (Art 15) | nothing per person stored (Art 11(1)) | `/showcases/analytics/my-data` → *Export*: the session the browser's `_v10r_sid` names, its events (≤ 500) | account export (unchanged) |
| Erasure (Art 17) | as above | *Delete*: that session's events and row, in one transaction; the cookie is cleared | account deletion cascades (unchanged) |
| Objection (Art 21) / withdrawal (Art 7(3)) | no per-person processing to object to; the bot lane holds no identifier | the banner: collection stops, queued events are dropped, cookie deleted | same banner (#197) |

Proof is possession of the random session cookie, sent by the browser itself; no address,
User-Agent or other signal is collected to answer a request, and nothing is matched by visitor
id. That is deliberate: two people behind one NAT with the same browser build share a visitor
id for a day, so a match by recomputed hash would disclose or delete the other person's rows
(the issue's shared-IP collision). Earlier sessions of the same requester are therefore not
reachable: within their day only ambiguously (Art 11(2) does not oblige a guess, Art 12(2)),
after it not at all. Both are stated on the page and in `/privacy` § 13. The actions are
limited to 10 per 10 minutes per address and cost two statements when a cookie is present,
none otherwise. Security-purpose data (F10, F12–F14) stays outside these paths (§ 3.7); an
objection to it meets compelling legitimate grounds (Art 21(1)) — a statement for the owner
to confirm, not a decision made here.

### 11.3 Key rotation, and the transition

Rotation is now a property of the construction: a new salt every UTC day, deleted after it.
Once a day's salt is gone, nobody — operator included, `ANALYTICS_VISITOR_SALT` or not — can
recompute that day's ids from an address and browser, so those rows no longer relate to an
identifiable connection. The subkey (or its `ANALYTICS_VISITOR_SALT` override) can be rotated
at any time; it costs at most the continuity of the current day. Cost: one database round trip
per instance and day on the consented write paths; none on page renders.

Transition, with no data rewritten:

- rows written before the deploy keep their `v1_` ids (one key for every day) until the 60-day
  sweep removes them, i.e. by deploy + 60 days; until then the old key could still link them;
- consent records written before the deploy keep `visitor_id` and `ua_hash` until the 395-day
  sweep, unless the owner approves clearing them earlier (O2);
- dashboards over a range now count **visitor-days** (the admin labels say so); a range that
  spans the deploy mixes both constructions.

### 11.4 Retention, justified per purpose

| Dataset | Window | Purpose it serves | Why not shorter |
|---|---|---|---|
| visitor day salts | ≤ 1 d after its day | link one day's rows | it is the identifier; kept only through its day |
| events, sessions | 60 d | consented page and journey detail; 30-day dashboard plus a month to compare | the 30-day range needs 30 d; the second month answers "did a change help" |
| user events | 180 d | how an account is used over time (consented) | seasonality; erased with the account |
| consent records | 395 d | Art 7(1): show the mechanism and the choice made at a time | the consent cookie lasts 180 d, so 210 d would cover the choice plus a month; a key-free record no longer relates to a person, so the longer window keeps no personal data. The keyed rows from before #198 are the exception (O2, O7) |
| page request counts, rollups | 365 d | page use and cost over a year; no identifier | — (no personal reference) |
| bot hits | 180 d | crawl cadence; no identifier | — |
| rate-limit keys (F10) | 2 × window + 1 s | security | set by the library |
| admin audit log (F12) | 365 d | accountability | unchanged, outside analytics |

### 11.5 Decisions for the owner and legal review

| # | Decision | Recommendation |
|---|---|---|
| O1 | Apply the schema change before the deploy: create `analytics.visitor_day_salts` (+ GRANT SELECT, INSERT, DELETE to the runtime role), `ALTER consent_events.visitor_id DROP NOT NULL` | Expand first, per `docs/stack/ops/cloud-database-changes.md`; the deployed code needs both |
| O2 | Clear `visitor_id` and `ua_hash` of existing consent records (historical data) | Yes, once D5's legal check agrees; otherwise they age out by the 395-day sweep |
| O3 | Drop the two consent columns afterwards | After O2; a destructive migration |
| O4 | Art 7(1) sufficiency of a key-free record (D5) | Legal check. If a per-person link is wanted, a random receipt id in the consent cookie is the minimal option, not a connection hash |
| O5 | Visitor-days instead of cross-day unique visitors | Keep: the site's decisions are about pages; reversible by one construction change, never by re-adding a cross-day key silently |
| O6 | The rights page lives under `/showcases`; `/privacy` links to it | Acceptable while it is the only anonymous-lane rights tool; move it if the owner wants it beside `/privacy` |
| O7 | Consent window 395 d against a 180-day consent cookie | Shorten to 210 d if the legal check (O4) sees no need for an annual cycle; it changes `/privacy` text |

D1 and D7 are unchanged.

## Related

- [two-lane-model.md](./two-lane-model.md) · [legitimate-interest.md](./legitimate-interest.md) · [dpia-screening.md](./dpia-screening.md) · [activation.md](./activation.md)
- [cost-attribution-census.md](./cost-attribution-census.md) — #164 evidence, candidates C1–C10
- [../../stack/capabilities/gdpr.md](../../stack/capabilities/gdpr.md) — data-subject rights
