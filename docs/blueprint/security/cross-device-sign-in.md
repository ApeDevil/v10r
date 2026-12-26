---
description: "How a second device gets signed in with a phone, without a camera on the desktop."
---

# Cross-device sign-in

How a second device gets signed in without a camera on the desktop, as a reusable reference:
a phone passkey through the browser's own cross-device (hybrid) sign-in, and a desktop-approved
QR session transfer. The working exhibit is the showcase `/showcases/cross-device`; it runs
on isolated demo accounts, never on v10r accounts. This page is the design, the threat assessment
against [RFC 10027](https://www.rfc-editor.org/rfc/rfc10027.html) (BCP 247, *Best Current Practice
for Security of Cross-Device Flows*), the evidence, and what another product needs to adopt it.

## Two flows, two jobs

| Flow | Who proves what | What the desktop does | When to use it |
|---|---|---|---|
| **Phone passkey** (WebAuthn hybrid transport) | The phone holds the private key and verifies the user; the browser and the phone check proximity over Bluetooth | Shows the *browser's own* QR code; never scans | Signing **in** on a desktop with a credential that lives on the phone |
| **QR session transfer** | The signed-in desktop vouches for a phone the user holds; the user carries a code from the phone to the desktop and confirms the account on the phone | Shows a single-use QR code, then takes the six-digit code the phone shows | Adding a **phone** to an account that is signed in on the desktop |

The two are different on purpose. A passkey is a credential: it lets a device start sessions
later. A session is a browser being signed in now. A phone that received a session by QR holds no
passkey, and saving a passkey signs nothing in. The showcase says this next to the status, because
users routinely conflate "my phone is signed in" with "my phone can sign me in".

Both keep the desktop camera-free: in each, the desktop *displays* and the phone *scans*.

## Phone passkey

- **User verification is required and enforced by the server.** Registration and sign-in ask for
  `userVerification: 'required'`, and the server verifies with `requireUserVerification: true` and
  checks the UV flag of the result again, so an authenticator that only proves presence is refused
  (`not-verified`) and no passkey or session is created.
- Registration asks for a discoverable credential (`residentKey: required`). "Save a passkey on a
  phone" sets WebAuthn's `hints: ['hybrid']` (`preferredAuthenticatorType: 'remoteDevice'`),
  "on this device" sets `client-device`.
- Sign-in sends an empty `allowCredentials`, so the browser offers every passkey it can reach,
  including "use a phone or tablet". "Sign in with a passkey on a phone" adds `hints: ['hybrid']`.
- The page reads `PublicKeyCredential.getClientCapabilities().hybridTransport` where the browser
  offers it, and says *reported*, *not reported* or *cannot be detected*. The report is advisory:
  the button stays, because absent capability reporting is not absent capability.
- The response's `authenticatorAttachment` tells whether the assertion came from another device
  (`cross-platform`); the showcase reports it.
- Ordinary sign-in stays: without passkey support, on a preview deployment (passkeys are off
  there, `passkeysEnabled`), when the ceremony is cancelled, or when verification is refused,
  "Start a demo account" and the QR transfer still work. A cancelled prompt (`NotAllowedError`) is
  a quiet dismissal, not an error.

**Isolation from the site's own passkeys.** Demo passkeys are registered for the registrable
domain (`v10r.dev`), while Better Auth's passkeys use the site host (`www.v10r.dev`)
(`demoRelyingParty`, `auth/index.ts`). Authenticators scope credentials to their RP ID, so the real
login's autofill never offers a demo passkey and the demo never sees a real one. A credential that
is not in the demo tables is refused as `unknown-passkey`, so the two can never link.

## QR session transfer

```
desktop (signed in)          server                                   phone
  Add phone  ───────────────► start: handle (32 B), digest stored,
                              stage=pending, 3-min expiry
  QR: …/cross-device#transfer=<handle>  ───────── scan ─────────────►  page reads the fragment,
                                                                        strips it from the URL
                              claim: pending→claimed atomically, ◄────  POST { handle }
                              receiver secret → cookie (this browser),
                              random 6-digit code → phone only,
                              its digest stored, network signal
  sees phone hint, network                                             shows the code and the
  warning, a code field                                                account it would join
  types the code, Approve ──► approve: claimed→approved only by the
                              initiating session and only with the
                              matching code; 3 wrong → mismatched
                                                                       "The desktop approved this
                                                                       phone. Sign in to <account>?"
                                                                       (names any account this
                                                                       phone is signed in to now)
                              redeem: approved→redeemed atomically, ◄── POST { consent } (receiver cookie)
                              only for the claiming browser, only with
                              consent naming the account and the
                              phone's current session, only while the
                              initiating session is live; issues a NEW
                              session and ends the replaced one
  sessions list shows the phone; Revoke ends it, the desktop stays signed in
```

| Property | How it holds | Where |
|---|---|---|
| Scanning grants nothing | Claim gives a receiver cookie only; a session needs the desktop's approval and the phone's consent | `claimTransfer`, `redeemTransfer` |
| Code shown only on the phone | The code is drawn at claim, returned once to the scanning phone (`no-store`), stored as a SHA-256 digest salted with the handle digest; no status answer carries it | `claimTransfer`, `approveTransfer` |
| Bound to the intended request | Approval is one guarded UPDATE on `id`, initiating `session_id`, `stage = 'claimed'`, expiry and the code digest | `approveTransfer` |
| Bounded attempts | Three wrong codes close the request (`mismatched`); the counter moves in one UPDATE that also closes it, and a DB check caps it, so racing attempts cannot exceed it. Malformed input spends no attempt | `MAX_WRONG_CODES` |
| Bound to the receiving browser | Redemption matches the digest of the receiver cookie set at claim | `redeemTransfer` |
| Explicit phone consent | Redemption needs `consent: { account, replacing }`; the account must be the transfer's and `replacing` must name the session this phone holds now (or `null`), or it is refused (`consent-required`, `consent-stale`) and nothing changes | `readConsent`, `redeemTransfer` |
| No silent account replacement | A phone already signed in sees which account it would leave; the old session is ended in the same statement that issues the new one, and only when consent named it | `redeemTransfer` |
| Short-lived, single-use | 3-minute expiry; every transition filters on the previous stage | `TRANSFER_TTL_MS` |
| Atomic redemption | One statement flips `approved → redeemed`, inserts the session and ends the replaced one; a racing second gets nothing | `redeemTransfer` |
| Competing scans | Only one claim can move `pending → claimed` | `claimTransfer` |
| Initiator still signed in | Redemption requires the initiating session to be live | `redeemTransfer` |
| Independent, revocable session | The phone gets its own token; revoking it never touches the desktop's | `revokeSiblingSession` |
| No secrets at rest | Handles, codes, receiver secrets and session tokens are stored only as SHA-256 digests; IPs never stored | schema `showcase.cross_device_*` |
| No reusable secret in the QR | The QR carries a single-use, 3-minute handle in the URL **fragment** (never sent in a request line, so it reaches no access log); the page posts it in a body and removes it from the address bar | `+page.svelte` |
| Cookies stay narrow | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/showcases/cross-device`; disclosed in the privacy policy | `demo-cookies.ts`, `privacy/_policy` |

### Capacity is a constraint

A live demo account holds one of 300 global slots, a live session one of six slots of its account,
a passkey one of five. Each is a column with a unique index (partial on `revoked_at IS NULL` for
sessions) and a range check, so the database refuses a seventh session whichever path issues it
— demo start, passkey sign-in or transfer redemption — however the requests interleave. An issuer
reads the taken slots, inserts into a free one, and on a unique violation reads again; it gives up
only when it sees no free slot or after more lost races than the capacity, which cannot happen
without other issuers filling it (`claimFreeSlot`). Revoking a session frees its slot.

### Polling

Both screens poll one status endpoint while a transfer is open. The delay starts at 1 s, grows
by 1.5× to 5 s, and drops back to 1 s when the stage changes. Polling stops at a terminal stage,
5 s after the transfer's expiry, after 60 requests, on cancel or decline, when the page is left
(`onDestroy`, `pagehide`), and pauses while the tab is hidden. The phone stops when the desktop
approves and waits for the user's tap. Worst case for one 3-minute transfer: 40 requests without
a stage change and 45 with two (measured in `cross-device-view.test.ts`); the fixed 2.5 s
interval it replaces sent up to 72.

## Threat assessment (RFC 10027)

RFC 10027 § 2 asks for a risk assessment, a selection of mitigations from § 6.1, and proximity
as one of them. Its two attacks map onto these flows as follows.

**Cross-Device Session Phishing (CDSP, § 4.2)** — the attacker gets the user to hand over the
transfer QR (a screenshot, "scan this for support") and scans it on the attacker's phone. That
alone fails: the code appears only on the attacker's phone, and the desktop approves nothing
until someone *types* that code on it. The attacker must now get the user to type six digits the
attacker dictates into the user's own desktop, which is a deliberate act, not a pick from a short
list that can be guessed or nudged. This is the residual path (RFC § 6.1.17's limitation: a
phishing step can collect the out-of-band data first). The copy on both screens says to type the
code only for a phone in your own hand and never to read it to anyone. Guessing is bounded at
three tries against 10⁶ codes (3 in a million per transfer).

**Cross-Device Consent Phishing (CDCP, § 1.1)** — an attacker starts a flow and tricks the user
into approving it. The transfer can only be *started* by a signed-in desktop (§ 6.1.15
Authenticate then Initiate), and approval happens on that same desktop, so an attacker cannot
start a request that lands on the victim's approval screen. On the phone, a second consent names
the account, so a user who scanned a stranger's QR sees an account that is not theirs and can
decline. For the passkey flow, WebAuthn binds the assertion to the origin, requires user
verification, and the hybrid transport requires Bluetooth proximity, which RFC § 6.1.1 names the
RECOMMENDED approach.

| RFC 10027 § 6.1 mitigation | Applied | Notes |
|---|---|---|
| 6.1.1 Establish proximity | Passkey: yes (BLE in hybrid). QR: a hint only | See *Network hint* below |
| 6.1.2 Short-lived codes | Yes | 3 minutes, capped at the desktop session's own expiry |
| 6.1.3 One-time codes | Yes | Every stage transition is single-shot; a replayed scan, approval or redemption finds nothing |
| 6.1.4 Unique codes | Yes | 256-bit handle, unique digest index; the six-digit code is salted per transfer |
| 6.1.6 Detect and remediate | Yes | The desktop lists every session of the account with its origin and device; revoke is immediate |
| 6.1.10 Short-lived tokens | Yes | Demo sessions end with the demo account (2 h) |
| 6.1.11 Rate limits | Yes | Per IP: start 10/10 min, ceremony 30/min, status 120/min; three code attempts per transfer; slot caps per account and globally |
| 6.1.14 User experience | Yes | Context on both screens (account, device, network, the account the phone would leave); decline and cancel as prominent as approve |
| 6.1.15 Authenticate then initiate | Yes | Only a signed-in desktop can start a transfer; see *Fresh authentication* |
| 6.1.16/6.1.17 Out-of-band binding | Yes | The code travels from the phone to the desktop through the user |
| 6.1.12 Sender-constrained tokens | No | Session cookies are bearer cookies; see remaining risks |

**Unintended account linking.** A transfer never merges or links accounts: it issues a session
for the initiating account only, after the phone consented to that account by name. A phone that
is signed in to another demo account is told which one it leaves, and its old session ends only
with that consent; declining, cancelling, expiry or any failure leave it as it was. Demo and real
credentials cannot meet (RP ID split above).

**Relay (residual).** A real-time relay (the attacker mirrors the victim's QR to their own phone
and relays the code back) still needs the victim to type the relayed code on their own desktop
and the attacker to confirm on the relayed phone within three minutes. Typing makes this harder
than picking, but a user who is being coached on a call can still do it; that is the residual
risk this reference accepts. The phone's consent screen does not help against a relay, because
the attacker holds that phone. A malicious browser extension or a compromised desktop is out of
scope (as in RFC § 4.3.10 for colluding users): it could approve anything.

**Network hint (weak by design).** The transfer compares the /24 (IPv4) or /48 (IPv6) network of
desktop and phone through per-transfer salted digests and **warns** on a mismatch. It never
blocks: a phone on mobile data is the normal case, and carrier NAT, VPNs, iCloud Private Relay
and IPv6 privacy addresses make a match neither proof of proximity nor a mismatch proof of
attack. No location, no stored address. It is a prompt to look at the phone in your hand, not a
control.

**Fresh authentication for sensitive transfers.** The demo starts a transfer from any live demo
session. A product with real value should require a recent sign-in (for example a user-verified
passkey assertion or step-up within the last five minutes, as in [../auth.md](../auth.md)) before
**Add phone**, so a session stolen or left open on a shared desktop cannot quietly add the
attacker's phone; it should also notify the account (email or the other sessions) when a phone is
added.

## Evidence

| Claim | Kind | Where |
|---|---|---|
| Six-digit code only on the phone and stored as a digest; malformed codes spend no attempt; replayed approval; concurrent wrong codes never exceed three; a correct and a wrong code raced settle in one approval; another transfer's code is refused | Database (PGlite, real Postgres, production schema) | `session-transfer.pglite.test.ts` |
| Consent required; consent for another account refused; consent that does not name the phone's current session refused; replacement only with consent naming it; decline, cancel and expiry keep the phone's existing session; success only with the session actually issued | Database | same |
| Transfer success, independent session, revocation while the desktop stays signed in, replayed scan and redemption, competing scans and redemptions, expiry, cancel, decline, signed-out initiator, other account cannot approve or revoke, no secrets or IPs at rest | Database | same |
| Session cap held when transfer redemptions and session issues race; revoking frees a slot; 305 racing demo starts produce exactly 300 accounts; seven racing passkey registrations store exactly five | Database | `capacity.pglite.test.ts`, `demo-passkeys.pglite.test.ts` |
| Slot retry and give-up logic | Unit | `capacity-slots.test.ts` |
| Passkey ceremonies require UV; registration and sign-in without UV refused with nothing stored; ordinary start still works; single-use challenge, wrong RP ID or origin refused, foreign credential refused, `hybrid` hints | Database, with a software authenticator (real ES256 WebAuthn responses, UV flag on and off) | `demo-passkeys.pglite.test.ts` |
| Polling bounds (40 / 45 requests per transfer) | Unit | `cross-device-view.test.ts` |
| Desktop and phone screens: code entry, wrong code, phone consent, replacing notice, redemption, fragment removal (en/de) | Simulated: real page in Chromium, API answers mocked | run during the pull request; noted there |
| Browser-managed hybrid sign-in, Bluetooth proximity, a real phone scanning a real QR, platform UV prompts | **Not verified** | needs the two-device procedure below |

## Two-device test procedure

Needs a production-like deployment (passkeys are off on previews) with the schema applied, a
desktop with Bluetooth and a current Chrome, Edge or Safari, and a phone with a passkey provider
(iCloud Keychain or Google Password Manager) and a screen lock, both online.

1. Desktop: open `/showcases/cross-device`, **Start a demo account**.
2. Desktop: **Add phone**. Phone: scan with the camera app, open the link. Expect a six-digit code and the account name on the phone, and on the desktop the phone's browser and system and a code field — no code on the desktop.
3. Desktop: type a wrong code once. Expect "not the code" with two attempts left and nothing on the phone. Type the right code, **Approve this phone**. Expect the phone to ask "Sign in to <account>?".
4. Phone: **Decline** once (start again from step 2 for the next step). Expect "nothing changed" on the phone and "declined" on the desktop. On a new transfer, tap **Sign in to <account>**. Expect the phone signed in and a second session ("added by QR code") on the desktop.
5. Desktop: **Revoke** the phone session. Phone: **Check this phone's session**. Expect "ended"; the desktop stays signed in.
6. Replacement: on the phone, **Start a demo account** (a second account). From the first desktop, add the phone again. Expect the phone's consent screen to name the account it would leave; confirm, and check that the phone now shows the first account.
7. Replay and expiry: scan a used QR again. Expect "already used". Start a transfer and let it sit 3 minutes. Expect "expired" on both, and no further status requests in the desktop's network panel.
8. Passkey: on the desktop, **Save a passkey on a phone**; the browser shows its own QR; scan it with the phone, unlock with face, fingerprint or PIN, save. **Sign out of the demo**, then **Sign in with a passkey on a phone**. Expect the browser's QR, a Bluetooth check, a UV prompt on the phone, and "Signed in with a passkey from another device".
9. Record for each step: desktop OS and browser, phone OS and browser, pass or fail, and what the capability line reported.

## Remaining risks and limits

- **Coached code entry and real-time relay** (above) are the residual CDSP path; typed codes
  reduce it, they do not remove it.
- **Bearer sessions.** A stolen session cookie works anywhere until revoked or expired; device
  binding (DBSC) is not used.
- **Network hint** only warns (above).
- **Capability reporting** (`getClientCapabilities`) is missing in some browsers; hybrid may still
  work there. Firefox on Linux generally has no hybrid transport; Bluetooth must be on and allowed.
  Requiring UV excludes security keys without a PIN or biometric.
- **Capacity under contention.** Slots make the caps exact, but a burst of issuers for the last
  slot costs extra round trips (bounded by the capacity) before the losers are told "full".
- **Demo data** is public by nature: anyone can start a demo account; the global slot cap, the
  rate limits and the two-hour sweep bound it.

## Adopting it (Densho prerequisites)

The pattern carries over; the demo tables do not. A product adopting it needs:

1. Its real session store to issue a **new** session for the phone (never copy the desktop's
   token), to revoke one session without the others, and to end a replaced session in the same
   transaction that issues the new one.
2. The transfer table (or equivalent) with the same guarded transitions, digests only, and a
   sweep; the atomicity, code-limit, consent and capacity tests ported to its database.
3. "Authenticate then initiate" bound to its own sign-in, with fresh authentication before **Add
   phone** and a notification when a phone is added.
4. Its RP ID decided once: passkeys created under one RP ID never work under another.
5. Its capacity limits as constraints (or one locking transaction) on every issuance path.
6. Its rate limits, audit events (`transfer.approved`, `transfer.redeemed`, `session.revoked`)
   and a user-visible session list.
7. Its cookie disclosure for the session and receiver cookies.
8. The two-device procedure run on its target browsers and recorded.

## Cost

Run-time work exists only while someone uses the showcase: the page is prerendered and its words
travel as page data in one language; all state goes through the
`/api/showcases/cross-device/*` endpoints. Each is rate-limited per IP before any database work,
bodies are capped at 16 KiB, status polling backs off and is bounded as above, demo accounts are
capped globally and swept by the daily `session-cleanup` job.

## Related

- [../auth.md](../auth.md) — the site's own passkeys and step-up
- [threat-model.md](threat-model.md) — assets, adversaries and accepted risks
- `src/lib/server/showcases/cross-device/` — the domain; `src/routes/api/showcases/cross-device/` — the adapters
