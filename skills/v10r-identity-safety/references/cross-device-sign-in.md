# Cross-device sign-in

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 5/6 invariants verified, 1 partial · **Risk:** high — hands out sessions; the threats are listed in the design page and v10r runs it on demo accounts only

A signed-in desktop shows a QR code, the phone scans it and shows six digits, and the desktop types them to approve: the phone gets its own session that can be ended alone. The other way round, a passkey on the phone signs the desktop in.

**When to use:** Use when people should bring a phone into an account that is open on the desktop, or use a phone passkey on a desktop, without typing an address or a password.

**Capabilities:** cross-device sign-in · qr code sign-in · session transfer

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/cross-device-sign-in)

**Needs:** required relational-db

## Avoid when

- An email code is good enough: this adds a second screen, a poll and a code to a sign-in people do rarely
- The code would be read out or photographed by strangers: the approval protects against a wrong scan, not against a tricked owner

## Alternatives

- **Email link or code opened on the phone** — prefer when the phone already has the mailbox
- **A synced passkey** — prefer when both devices belong to the same platform account

## Docs

- `docs/blueprint/security/cross-device-sign-in.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/security/cross-device-sign-in.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/security/cross-device-sign-in.md))

## Code

- `src/lib/server/showcases/cross-device/` — Runs on demo accounts, apart from v10r’s own sign-in ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/showcases/cross-device) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/showcases/cross-device))
- `src/lib/showcases/cross-device/` — Polling and the page’s states ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/showcases/cross-device) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/showcases/cross-device))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/showcases/cross-device/session-transfer.pglite.test.ts` — verifies (passed, current) · covers scan-grants-nothing, used-once-and-short, guesses-are-bounded, only-digests-stored, phone-session-stands-alone ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/cross-device/session-transfer.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/cross-device/session-transfer.pglite.test.ts))
- db-test `src/lib/server/showcases/cross-device/demo-passkeys.pglite.test.ts` — partially verifies (passed, current) · covers passkey-verifies-the-person (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/cross-device/demo-passkeys.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/cross-device/demo-passkeys.pglite.test.ts))

## Proof

- [`/showcases/cross-device`](https://www.v10r.dev/showcases/cross-device)

## Invariants

- `scan-grants-nothing` [verified] A scan alone gives no session. The desktop that started must type the code the phone shows, and the phone must agree to the account it is told.
- `used-once-and-short` [verified] A transfer works once, for the browser that claimed it, and dies after minutes; of two at once exactly one wins.
- `guesses-are-bounded` [verified] A few wrong codes close the transfer, also when they arrive together.
- `only-digests-stored` [verified] Handles, codes and tokens are stored as digests, never as they are.
- `phone-session-stands-alone` [verified] The phone’s session is its own: ending it leaves the desktop signed in, and ending the desktop’s before the last step stops the transfer.
- `passkey-verifies-the-person` [partially verified] The phone passkey signs in only when the authenticator verified the person, not just a touch.

## Emulation notes

- Put the handle behind the # of the address in the QR code. A fragment is not sent to the server, so it reaches no access log; the page posts it and removes it from the address bar.
- The code travels from the phone to the desktop, never the other way. A code shown on the desktop could be read by whoever tricked the owner into scanning.
- Do each step as one UPDATE that names the stage it expects. Two requests at once then cannot both win.
- Say who will be signed in, and who will be signed out, on the phone before it agrees.
- Poll slowly and stop when the transfer ends; an open tab otherwise asks all night.

## Relationships

**References (context only, never a step)**

- [Passkeys](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/passkeys.md) — The same credential on one device; here the phone holds it for the desktop.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `cross-device-sign-in` in `pattern-library/registry.json`._
