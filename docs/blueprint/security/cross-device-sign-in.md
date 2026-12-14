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
| **Phone passkey** (WebAuthn hybrid transport) | The phone holds the private key; the browser and the phone check proximity over Bluetooth | Shows the *browser's own* QR code; never scans | Signing **in** on a desktop with a credential that lives on the phone |
| **QR session transfer** | The signed-in desktop vouches for a phone the user holds | Shows a single-use QR code, then asks the user to pick the number the phone shows | Adding a **phone** to an account that is signed in on the desktop |

The two are different on purpose. A passkey is a credential: it lets a device start sessions
later. A session is a browser being signed in now. A phone that received a session by QR holds no
passkey, and saving a passkey signs nothing in. The showcase says this next to the status, because
users routinely conflate "my phone is signed in" with "my phone can sign me in".

Both keep the desktop camera-free: in each, the desktop *displays* and the phone *scans*.

## Phone passkey

- Registration asks for a discoverable credential (`residentKey: required`, user verification
  preferred). "Save a passkey on a phone" sets WebAuthn's `hints: ['hybrid']`
  (`preferredAuthenticatorType: 'remoteDevice'`), "on this device" sets `client-device`.
- Sign-in sends an empty `allowCredentials`, so the browser offers every passkey it can reach,
  including "use a phone or tablet". "Sign in with a passkey on a phone" adds `hints: ['hybrid']`.
- The page reads `PublicKeyCredential.getClientCapabilities().hybridTransport` where the browser
  offers it, and says *reported*, *not reported* or *cannot be detected*. The report is advisory:
  the button stays, because absent capability reporting is not absent capability.
- The response's `authenticatorAttachment` tells whether the assertion came from another device
  (`cross-platform`); the showcase reports it.
- Ordinary sign-in stays: without passkey support, on a preview deployment (passkeys are off
  there, `passkeysEnabled`), or when the ceremony is cancelled, "Start a demo account" and the QR
  transfer still work. A cancelled prompt (`NotAllowedError`) is a quiet dismissal, not an error.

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
                              number + two decoys, network signal
  sees phone hint, network                                             shows the number
  warning, three numbers
  picks one ────────────────► approve: claimed→approved only by the
                              initiating session and only with the
                              matching number; 3 wrong → mismatched
                              redeem: approved→redeemed atomically, ◄── POST (receiver cookie)
                              only for the claiming browser, only while
                              the initiating session is live; issues a
                              NEW session for the phone
  sessions list shows the phone; Revoke ends it, the desktop stays signed in
```

| Property | How it holds | Where |
|---|---|---|
| Scanning grants nothing | Claim gives a receiver cookie only; a session needs the desktop's approval | `claimTransfer`, `redeemTransfer` |
| Bound to the intended request | Approval is a guarded UPDATE on `id`, initiating `session_id`, `stage = 'claimed'`, expiry and `match_code` | `approveTransfer` |
| Bound to the receiving browser | Redemption matches the digest of the receiver cookie set at claim | `redeemTransfer` |
| Short-lived, single-use | 3-minute expiry; every transition filters on the previous stage | `TRANSFER_TTL_MS` |
| Bounded attempts | Three wrong numbers close the request (`mismatched`); DB check caps the counter | `MAX_WRONG_CHOICES` |
| Atomic redemption | One statement flips `approved → redeemed` and inserts the session; a racing second gets nothing | `redeemTransfer` |
| Competing scans | Only one claim can move `pending → claimed` | `claimTransfer` |
| Initiator still signed in | Redemption requires the initiating session to be live | `redeemTransfer` |
| Independent, revocable session | The phone gets its own token; revoking it never touches the desktop's | `revokeSiblingSession` |
| No secrets at rest | Handles, receiver secrets and session tokens are stored only as SHA-256 digests; IPs never stored | schema `showcase.cross_device_*` |
| No reusable secret in the QR | The QR carries a single-use, 3-minute handle in the URL **fragment** (never sent in a request line, so it reaches no access log); the page posts it in a body and removes it from the address bar | `+page.svelte` |
| Cookies stay narrow | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/showcases/cross-device` | `demo-cookies.ts` |

## Threat assessment (RFC 10027)

RFC 10027 § 2 asks for a risk assessment, a selection of mitigations from § 6.1, and proximity
as one of them. Its two attacks map onto these flows as follows.

**Cross-Device Session Phishing (CDSP, § 4.2)** — the attacker gets the user to hand over the
transfer QR (a screenshot, "scan this for support") and redeems it on the attacker's phone. Here
that alone fails: the desktop asks the *user* to pick the number shown on the phone that scanned.
The attacker must also talk the user into picking the attacker's number, which is the residual
risk (RFC § 6.1.17's limitation: a phishing step can collect the out-of-band data first). The
copy on both screens says to pick a number only for a phone in your own hand and never to read
it to anyone.

**Cross-Device Consent Phishing (CDCP, § 1.1)** — an attacker starts a flow and tricks the
user into approving it. The transfer can only be *started* by a signed-in desktop (§ 6.1.15
Authenticate then Initiate), and approval happens on that same desktop, so an attacker cannot
start a request that lands on the victim's approval screen. For the passkey flow, WebAuthn binds
the assertion to the origin and the hybrid transport requires Bluetooth proximity, which RFC
§ 6.1.1 names the RECOMMENDED approach.

| RFC 10027 § 6.1 mitigation | Applied | Notes |
|---|---|---|
| 6.1.1 Establish proximity | Passkey: yes (BLE in hybrid). QR: a signal only | The transfer compares the /24 (IPv4) or /48 (IPv6) network of desktop and phone through per-transfer salted digests and **warns** on a mismatch; it does not block, because a phone on mobile data is the normal case. No location, no stored address |
| 6.1.2 Short-lived codes | Yes | 3 minutes, capped at the desktop session's own expiry |
| 6.1.3 One-time codes | Yes | Every stage transition is single-shot |
| 6.1.4 Unique codes | Yes | 256-bit handle, unique digest index |
| 6.1.6 Detect and remediate | Yes | The desktop lists every session of the account with its origin and device; revoke is immediate |
| 6.1.10 Short-lived tokens | Yes | Demo sessions end with the demo account (2 h) |
| 6.1.11 Rate limits | Yes | Per IP: start 10/10 min, ceremony 30/min, status 120/min; global live-account cap |
| 6.1.14 User experience | Yes | Context on both screens (account, device, network), decline and cancel as prominent as approve |
| 6.1.15 Authenticate then initiate | Yes | Only a signed-in desktop can start a transfer |
| 6.1.16/6.1.17 Out-of-band binding | Yes | Number comparison: the phone shows one number, the desktop offers three |
| 6.1.12 Sender-constrained tokens | No | Session cookies are bearer cookies; see remaining risks |

**Unintended account linking.** A transfer never merges or links accounts: it issues a session
for the initiating account only, the phone shows which account it is joining, and a demo session
already present on that phone is ended, not combined. Demo and real credentials cannot meet (RP ID
split above).

**Relay.** A real-time relay of the QR page to a remote victim still needs the victim to pick the
relayed phone's number on their own desktop; the network warning raises the cost. A malicious
browser extension or a compromised desktop is out of scope (as in RFC § 4.3.10 for colluding
users): it could approve anything.

## Evidence

| Claim | Kind | Where |
|---|---|---|
| Transfer success, independent session, revocation while the desktop stays signed in | Automated, real Postgres (PGlite) | `session-transfer.pglite.test.ts` |
| Replay of scan and redemption, competing scans and redemptions, mismatch cap, expiry, cancel, decline, signed-out initiator, other account cannot approve or revoke | Automated, real Postgres | same |
| Secrets and IPs never at rest | Automated | same ("stores only digests") |
| Passkey registration and sign-in, single-use challenge, wrong RP ID or origin refused, foreign credential refused, cross-account ceremony refused, `hybrid` hints | Automated with a software authenticator (real ES256 WebAuthn responses) | `demo-passkeys.pglite.test.ts` |
| Desktop and phone screens, number comparison, wrong choice, redemption, fragment removal (en/de) | Simulated: real page in Chromium, API answers mocked | run during the pull request; screenshots attached there |
| Browser-managed hybrid sign-in, Bluetooth proximity, a real phone scanning a real QR | **Not verified** | needs the two-device procedure below |

## Two-device test procedure

Needs a production-like deployment (passkeys are off on previews), a desktop with Bluetooth and
a current Chrome, Edge or Safari, and a phone with a passkey provider (iCloud Keychain or Google
Password Manager), both online.

1. Desktop: open `/showcases/cross-device`, **Start a demo account**.
2. Desktop: **Add phone**. Phone: scan with the camera app, open the link. Expect a two-digit number on the phone, and on the desktop the phone's browser and system.
3. Desktop: pick a wrong number once. Expect "not the number" and no phone session. Then pick the right one. Expect the phone to say it is signed in, and a second session ("added by QR code") on the desktop.
4. Desktop: **Revoke** the phone session. Phone: **Check this phone's session**. Expect "ended"; the desktop stays signed in.
5. Replay: scan the same QR again. Expect "already used". Start a new transfer and let it sit 3 minutes. Expect "expired" on both.
6. Passkey: on the desktop, **Save a passkey on a phone**; the browser shows its own QR; scan it with the phone and save. **Sign out of the demo**, then **Sign in with a passkey on a phone**. Expect the browser's QR, a Bluetooth check, and "Signed in with a passkey from another device".
7. Record for each step: desktop OS and browser, phone OS and browser, pass or fail, and what the capability line reported.

## Remaining risks and limits

- **Number-comparison social engineering** (above) is the residual CDSP path; it is reduced, not
  removed. A stricter variant would type the phone's code on the desktop instead of picking.
- **Bearer sessions.** A stolen session cookie works anywhere until revoked or expired; device
  binding (DBSC) is not used.
- **Network signal** is weak by design (carrier NAT, VPNs, IPv6 privacy addresses) and only warns.
- **Capability reporting** (`getClientCapabilities`) is missing in some browsers; hybrid may still
  work there. Firefox on Linux generally has no hybrid transport; Bluetooth must be on and allowed.
- **Polling** costs one status request per device every 2.5 s while a transfer is open, at most
  about 72 per device per transfer, capped by the status rate limit.
- **Demo data** is public by nature: anyone can start a demo account; the live-account cap, the
  rate limits and the two-hour sweep bound it.

## Adopting it (Densho prerequisites)

The pattern carries over; the demo tables do not. A product adopting it needs:

1. Its real session store to issue a **new** session for the phone (never copy the desktop's
   token) and to revoke one session without the others.
2. The transfer table (or equivalent) with the same guarded transitions, digests only, and a
   sweep; the four atomicity tests ported to its database.
3. "Authenticate then initiate" bound to its own sign-in, ideally a fresh step-up before **Add
   phone** for accounts with real value.
4. Its RP ID decided once: passkeys created under one RP ID never work under another.
5. Its rate limits, audit events (`transfer.approved`, `session.revoked`) and a user-visible
   session list.
6. A decision on the residual risk: pick-a-number (this reference) or type-the-code.
7. The two-device procedure run on its target browsers and recorded.

## Cost

Run-time work exists only while someone uses the showcase: the page is prerendered and its words
travel as page data in one language; all state goes through the
`/api/showcases/cross-device/*` endpoints. Each is rate-limited per IP before any database work,
bodies are capped at 16 KiB, status polling stops at the transfer's expiry or its end, demo
accounts are capped globally and swept by the daily `session-cleanup` job.

## Related

- [../auth.md](../auth.md) — the site's own passkeys and step-up
- [threat-model.md](threat-model.md) — assets, adversaries and accepted risks
- `src/lib/server/showcases/cross-device/` — the domain; `src/routes/api/showcases/cross-device/` — the adapters
