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
   Administrators must be freshly authenticated: a step-up within `STEPUP_TTL`, or a session
   signed in within that window. Denial is allowed without it.
4. The requesting browser checks `GET /api/device-sign-in` while it waits. Once approved, the
   status names the approving account, and the browser **redeems** explicitly
   (`POST /api/device-sign-in/session`): one guarded UPDATE moves `approved → redeemed`, then a
   **new** Better Auth session is created for that browser (server-only endpoint
   `issueDeviceSignInSession` in `auth/device-sign-in-session.ts`, so the session row, the ban
   check and the signed cookie are Better Auth's own). The issued session is recorded on the
   request and is revoked like any other session, without touching the approving one.

| Rule | How it holds | Where |
|---|---|---|
| Single use, short-lived | 5-minute requests; every transition filters on the previous stage | `DEVICE_SIGN_IN_TTL_MS`, `device-sign-in.ts` |
| Only the requesting browser gets the session | Redemption matches the digest of the browser secret cookie; codes and secrets are stored as SHA-256 digests only | `redeemDeviceSignIn`, `auth.device_sign_in` |
| Explicit, authenticated approval | Code entry and decision both require a live `auth.session` row of the approving account (checked in SQL, not from the cookie cache); redemption requires it still to be live | `liveApproverSession` |
| Bounded anonymous work | Per-IP start limit; at most `MAX_OPEN_DEVICE_SIGN_INS` open requests site-wide, held exact by a partial unique slot index | `startDeviceSignIn` |
| Bounded code guessing | Per-account code-entry limit (fails closed on a slow limiter) against a 2^34 code space | `DEVICE_SIGN_IN_CODE_ENTRY_LIMIT` |
| Bounded issuance | `MAX_DEVICE_SIGN_INS_PER_ACCOUNT_PER_DAY` approvals per account per rolling day | `decideDeviceSignIn` |
| No silent account switch | A browser that is already signed in can neither start nor redeem | the adapters |
| Privileged checks stay | Redemption withdraws the account's step-up freshness, so the new session cannot ride a verification made on the approving device (to add a passkey, change 2FA, approve another sign-in as admin) | `clearStepUp` |
| Retention | Swept daily a day after expiry; no IP stored | `session-cleanup` |

**Remote phishing (RFC 8628 §5.4) is the residual risk.** An attacker can start a request on
their own browser and talk a victim into entering the code. Approval is deliberate (typing a code,
then approving after seeing the requesting browser), short-lived and capped, but it cannot be made
impossible. The approval screen (#345) must say to enter only a code shown on a device in front of
you, that the browser named will get full access to the account, and must make Deny as prominent
as Approve. The QR flow is the same request: scanning only fills in the code.

Polling: the requesting page checks status only while a request is open, with backoff, and stops
at a final stage, at expiry, on cancel and when the page is hidden or left (as the showcase does,
[cross-device-sign-in.md](cross-device-sign-in.md)). Evidence:
`device-sign-in.pglite.test.ts` (database: wrong browser and account, denial, replay, expiry,
cancel, races, limits, admin freshness), `device-sign-in-session.test.ts` (session issue through
Better Auth, server-only, refused accounts, independent revocation).
