# Passwordless auth

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 4/5 invariants verified, 1 partial · **Risk:** medium — external managed service (email delivery)

Session-based authentication through Better Auth with a magic link or a six-digit code, each its own single-use email that expires in five minutes, with no passwords stored.

**When to use:** Use as the primary sign-in method to avoid password-related breach risk and reset friction.

**Capabilities:** magic link · otp

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/passwordless-auth)

**Needs:** required email-delivery, relational-db

## Avoid when

- Users cannot count on their mailbox: a failed or delayed email is a failed sign-in, so pair it with passkeys or OAuth

## Alternatives

- **Passkeys as the primary credential** — prefer when sign-in must resist phishing; an emailed code can be relayed

## Docs

- `docs/blueprint/auth.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))
- `docs/stack/auth/better-auth.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/auth/better-auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/auth/better-auth.md))

## Code

- `src/lib/server/auth/index.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/lib/auth-client.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/auth-client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/auth-client.ts))
- `src/lib/server/auth/send-auth-email.ts` — The one function to replace for another mail provider (RESEND_API_KEY, RESEND_FROM_EMAIL) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/send-auth-email.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/send-auth-email.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/auth/email-sign-in.pglite.test.ts` — verifies (passed, current) · covers works-once-and-expires, few-guesses, bound-to-address, same-answer-for-everyone (partly), banned-gets-nothing · claims: A code and a link each sign in once and expire; a code dies after three wrong guesses and works only for its own address; known and unknown addresses get the same answer; a banned account gets no session. With the mail provider failing, a link request answers 500 while a code request still answers success. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts))

## Proof

- [`/showcases/auth/authn`](https://www.v10r.dev/showcases/auth/authn)

## Invariants

- `works-once-and-expires` [verified] A code or a link signs in once and dies after five minutes.
- `few-guesses` [verified] After three wrong guesses a code is dead, the right one included.
- `bound-to-address` [verified] A code works only for the address it was sent to.
- `same-answer-for-everyone` [partially verified] A request for a known and an unknown address gets the same status and body.
- `banned-gets-nothing` [verified] A banned account gets no session from a valid code or link.

## Emulation notes

- Limit sending by address and by network, and charge a slot only when an email leaves, or a stranger can lock someone out of their inbox.
- Mail scanners open links. Let the link lead to a page with a button if your users’ mail is scanned, or offer the code.
- With the mail provider down, a link request fails here but a code request still answers success. Watch the send log, or nobody tells you.
- Six digits are safe only together with few guesses and a short life. Keep all three.
- Send one email per request, a code or a link. Two ways in one email double what a stolen inbox gives.

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [MCP authorization](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/mcp-authorization.md)
- [Session lifecycle UI](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/session-lifecycle-ui.md)
- [Auth forms](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/auth-forms.md)
- [Passkeys](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/passkeys.md)
- [Account setup as a small game](account-setup.md)
- [Step-up verification](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/step-up-verification.md)

**Referenced by**

- [OAuth sign-in](oauth-sign-in.md)


---

_Machine-readable record: `passwordless-auth` in `pattern-library/registry.json`._
