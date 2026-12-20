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
impossible. The approval screen (#345) must say to enter only a code shown on a device in front of
you, that the browser named will get full access to the account, and must make Deny as prominent
as Approve. The QR flow is the same request: scanning only fills in the code, so QR and typed entry share
every guarantee above (same binding, decision, cap and redemption).

Polling: the requesting page checks status only while a request is open, with backoff, and stops
at a final stage, at expiry, on cancel and when the page is hidden or left (as the showcase does,
[cross-device-sign-in.md](cross-device-sign-in.md)).

For the approval and requesting screens (#345): an admin answered `fresh_verification_required`
re-verifies on the approving device (second factor, or sign in again there); a redemption answered
`503` may retry while the request lives, `410` and `403` start over.

Evidence: `device-sign-in.pglite.test.ts` (database: wrong browser and account, denial, replay,
expiry, cancel after approval, races, limits, admin freshness), `device-sign-in-session.test.ts`
(session issue through Better Auth, server-only, refused accounts, independent revocation, no
cookie and no session left when recording fails or loses), `step-up.test.ts` and
`device-sign-in-request.test.ts` (proofs bound to one session, a device-issued session starts
without one, stale proofs, missing freshness store), `session/server.test.ts` (redemption
answers). PGlite runs one connection, so the cap and redemption races were also rehearsed on
PostgreSQL 16 with 16 concurrent connections: the locked approval held the cap in every round,
while the same statement without the lock exceeded it in every round.
