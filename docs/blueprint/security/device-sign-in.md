---
draft: true
---

# Device sign-in (code or QR, no camera needed)

A browser that is not signed in (a laptop, a desktop, a phone) can be signed in by a device that
already is, without a camera on either side. The design follows the device authorization grant
([RFC 8628](https://www.rfc-editor.org/rfc/rfc8628)), including its remote-phishing warning
(§5.4), but stays a first-party session flow: no OAuth client, no token endpoint.

1. The **requesting browser** starts a request (`POST /api/device-sign-in`). It gets a short code
   (`BCDF-GHJK`, eight consonants, ~34 bits) to display, and an `approvalAddress` to show as a QR
   code: `/auth/device#code=…`, the code in the fragment so it reaches no access log. The request
   is bound to this browser by a separate 256-bit secret in an `HttpOnly`, `SameSite=Strict`
   cookie scoped to `/api/device-sign-in`; the visible code alone can never collect a session.
2. On the **signed-in device** the person types the code (or scans the QR) and the code entry
   (`POST /api/device-sign-in/approvals`) binds the request to that session; no other account or
   session can decide it afterwards. The answer names the requesting browser (its user agent) and
   the request's times.
3. The same session **approves or denies** (`POST /api/device-sign-in/approvals/{id}`).
   Administrators must be freshly authenticated **on that session**: a second factor verified
   there, or that session itself created by an interactive sign-in (OAuth, magic link, email
   code, passkey, second factor), within `STEPUP_TTL`. Proofs are keyed by session id
   (`step-up.ts`), so a verification on another device never counts, and a session issued by a
   device sign-in starts with none: it cannot approve as an admin, nor pass a step-up gate, until
   it proves itself. Denial is allowed without it.
4. The requesting browser checks `GET /api/device-sign-in` while it waits. Once approved, the
   status names the approving account, and the browser **redeems** explicitly
   (`POST /api/device-sign-in/session`). The server-only Better Auth endpoint
   `issueDeviceSignInSession` (`auth/device-sign-in-session.ts`) finds the approved request by the
   browser secret, creates a **new** session (Better Auth's own row and ban check), and records it
   with one guarded UPDATE `approved → redeemed` that also stores `issued_session_id`. Only after
   that UPDATE wins is the signed cookie set. If it loses (a racing redemption, a cancel, expiry,
   the approving session ended) or fails, the new session is deleted and no cookie leaves, so
   `redeemed` always names the session it issued and no unrecorded session is ever delivered. The
   issued session is revoked like any other, without touching the approving one.

Redemption answers: `200` signed in; `410` the request is not redeemable (cookie cleared); `403`
the account may not sign in; `503` issuing or recording failed, nothing was delivered, and the
request stays approved for a retry until it expires. A request approved and then cancelled or
expired issues nothing and no longer counts against the daily cap.

| Rule | How it holds | Where |
|---|---|---|
| Single use, short-lived | 5-minute requests; every transition filters on the previous stage | `DEVICE_SIGN_IN_TTL_MS`, `device-sign-in.ts` |
| Only the requesting browser gets the session | Redemption matches the digest of the browser secret cookie; codes and secrets are stored as SHA-256 digests only | `redeemDeviceSignIn`, `auth.device_sign_in` |
| Explicit, authenticated approval | Code entry and decision both require a live `auth.session` row of the approving account (checked in SQL, not from the cookie cache); redemption requires it still to be live | `liveApproverSession` |
| Bounded anonymous work | Per-IP start limit; at most `MAX_OPEN_DEVICE_SIGN_INS` open requests site-wide, held exact by a partial unique slot index | `startDeviceSignIn` |
| Bounded code guessing | Per-account code-entry limit (fails closed on a slow limiter) against a 2^34 code space | `DEVICE_SIGN_IN_CODE_ENTRY_LIMIT` |
| Bounded issuance | `MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY` approvals per account per rolling day, counted and approved under a per-account transaction advisory lock so simultaneous approvals of different requests cannot pass it | `decideDeviceSignIn` |
| No silent account switch | A browser that is already signed in can neither start nor redeem | the adapters |
| Privileged checks stay | Every freshness proof is bound to the session that made it, so the new session cannot ride a verification made on the approving device (to add a passkey, change 2FA, revoke a session, delete the account, approve another sign-in as admin); the approver keeps its own | `step-up.ts` |
| Retention | Swept daily a day after expiry; no IP stored | `session-cleanup` |

**Remote phishing (RFC 8628 §5.4) is the residual risk.** An attacker can start a request on
their own browser and talk a victim into entering the code. Approval is deliberate (typing a code,
then approving after seeing the requesting browser), short-lived and capped, but it cannot be made
impossible. The approval screen says to approve only a sign-in started on a device in front of you, that the
browser named gets full access to the account, and draws Deny at least as prominently as Approve.
The QR flow is the same request: scanning only fills in the code, so QR and typed entry share every
guarantee above (same binding, decision, cap and redemption).

## Screens

**Requesting browser** (the sign-in screen, `/auth/login`, beside email, OAuth and passkeys,
which stay as they are): *Show a sign-in code* starts a request and shows the code, the approval
address to type (`<host>/auth/device`), the same address as a QR code (drawn on the server with
the start answer), the expiry time and a note never to read the code to anyone. While the request
is open the page checks its status with backoff (1 s growing to 5 s, at most 80 checks), pauses
while the page is hidden, and stops for good at a final stage, at expiry (then it says the code
expired), on cancel and when the page is left. Once approved it names the approving account
(name and email) and signs in only when the person chooses *Sign in as …*; *Not my account,
cancel* withdraws the request. A `503` keeps the request and offers *Try again*; `410`, `409` and
`403` end it with a new-code button.

**Approving device** (`/auth/device`, linked from Account → Security): a signed-out visitor is
asked to sign in first, and a scanned code is kept in this tab's session storage for five minutes
so it survives that sign-in. Signed in, the person sees which account is signed in here, types the
code (letters only, case and spacing ignored) or has it filled from the QR fragment, which is then
removed from the address bar. The review shows the requesting device (browser and system read from
its user agent, the full agent under *Browser details*), when it was requested and until when it
is valid, that the device will get full access to the named account, and the remote-phishing
warning (approve only a sign-in started yourself on a device in front of you). *Deny* is drawn as
the primary button, *Approve sign-in* beside it at the same size. An administrator who is not
freshly authenticated on this session is told so before typing the code and again on
`fresh_verification_required`: *Verify with your second factor* (the step-up dialog, then the
approval is retried on the same request) or *Sign in again on this device* (signs out and in; the
request was bound to the old session, so the other device shows a new code). Approved, denied, the
daily cap and a request that is no longer waiting each end with their own message; approval links
to the session list, where every session, the device-issued ones included, shows its browser and
system and is revoked on its own.

Both screens take their words from the server for the page's language (`device-sign-in-copy.ts`
beside the auth routes), so no message travels in all three languages in client code.

Evidence: `device-sign-in.pglite.test.ts` (database: wrong browser and account, denial, replay,
expiry, cancel after approval, races, limits, admin freshness), `device-sign-in-session.test.ts`
(session issue through Better Auth, server-only, refused accounts, independent revocation, no
cookie and no session left when recording fails or loses), `step-up.test.ts` and
`device-sign-in-request.test.ts` (proofs bound to one session, a device-issued session starts
without one, stale proofs, missing freshness store), `session/server.test.ts` (redemption
answers), `device-sign-in-journey.pglite.test.ts` (both screens' client calls through the real
routes: Maki → laptop by typed code, phone → desktop by the QR address, desktop → phone, an
administrator sent to verify again, denial, cancel, another account, expiry of an entered and an
unentered code, and Account → Security revoking the device-issued session while the device-issued
session of a two-factor account is refused revoking the approver's until it verifies its own second
factor), `showcase-isolation.test.ts` (the showcase and real sign-in share no server code, table or
endpoint, and the code simulation sends no request), `device-sign-in-poll.test.ts`
(status checks stop at a final stage, at expiry and on cancel, and pause while hidden). PGlite runs one connection, so the cap and redemption races were also rehearsed on
PostgreSQL 16 with 16 concurrent connections: the locked approval held the cap in every round,
while the same statement without the lock exceeded it in every round.

## Verified, and what is still open

| Area | State | Evidence |
|---|---|---|
| QR and typed code, both directions, ordinary and admin accounts | Verified offline | journey test through the real routes on PGlite |
| Deny, cancel, expiry, wrong browser or account, replay, races, daily and site caps | Verified offline | domain and journey tests; cap and redemption races also on PostgreSQL 16 |
| Fresh admin verification bound to the approving session | Verified offline | journey, `step-up.test.ts`, `device-sign-in-request.test.ts` |
| Independent revocation from Account → Security | Verified offline | journey (the real `revokeSession` action) |
| Passkeys and the other sign-in methods unchanged | Rendered | `/auth/login` on the dev server shows magic link, code, GitHub, Google and Passkey beside *Sign in with another device*; passkey proofs still count (`step-up.test.ts`) |
| Scanned code survives a signed-out visit | Rendered | `/auth/device#code=…` signed out: the fragment leaves the address bar, the code is kept in session storage |
| Showcase isolation | Verified offline | `showcase-isolation.test.ts`; the showcase stays on demo accounts |
| Schema push and `GRANT` on `auth.device_sign_in` in production | **Open (owner)** | the grant is listed in `runtime-role.manifest.sql`; nothing was applied |
| Deployment | **Open (owner)** | `vr dp` after the schema |
| Signed-in approval screen in a real browser, browser suite | **Not run** | needs a database and a signed-in account |
| Real devices, real camera scan, platform passkey prompts | **Not run** | owner walkthrough below |

## Owner walkthrough (real devices)

Before: the schema is pushed, `auth.device_sign_in` is granted to the runtime role, `vr dp` has
deployed it. Use v10r.dev, not a preview (passkeys are off there). Record for each step the
devices, browsers, pass or fail.

1. **Maki → laptop, no camera (Maki approves, admin).** Laptop, signed out: `/auth/login` →
   *Show a sign-in code*. Maki, signed in as admin: Account → Security → *Enter a sign-in code*
   (`/auth/device`). If it says you must verify again, use *Verify with your second factor*. Type
   the laptop's code (case and spaces do not matter). Expect the laptop's browser and system,
   the phishing warning, *Deny* as the primary button. *Approve sign-in*. Laptop: expect
   "approved by <your name and email>", then *Sign in as …*. Expect the laptop signed in.
2. **Laptop → Maki (laptop approves).** Sign Maki out, show a code on Maki, approve it on the
   laptop. The laptop session was itself issued by a device sign-in, so as admin it is not fresh:
   expect *Verify with your second factor* (or *Sign in again on this device* without one), then
   approval.
3. **Phone → desktop (phone approves, QR).** Desktop signed out: show a code. Phone signed in:
   scan the QR with the camera app; expect `/auth/device` with the code filled in. Approve, then
   *Sign in as …* on the desktop.
4. **Desktop → phone (desktop approves, typed).** Phone signed out: show a code; type it on the
   signed-in desktop's `/auth/device`; approve; sign in on the phone.
5. **Ordinary account.** Repeat step 3 with a non-admin account: no verification prompt.
6. **Deny, cancel, expiry.** Deny once (the requester says denied, nothing signs in). Cancel with
   *Not my account, cancel* after approval (nothing signs in). Leave a code for 5 minutes (the
   requester says expired and stops checking: no further `GET /api/device-sign-in` in the network
   panel).
7. **Revocation.** On the approving device, Account → Security: the new session shows its browser
   and system; revoke it; the other device is signed out at its next request, the approver stays
   signed in.
8. **Passkeys still work.** Sign out, sign in with *Passkey* on the login page.
9. **Phishing rule.** Check the approval screen reads clearly enough that you would refuse a code
   someone sent you.

The showcase `/showcases/cross-device` stays a separate demo on its own accounts; nothing done
there touches these sessions.
