# OAuth sign-in

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 4/5 invariants verified, 1 partial · **Risk:** medium — external managed service (OAuth identity providers)

Sign-in via OAuth 2.0 providers, GitHub, Google, Discord and Telegram, configured in Better Auth, with provider tokens encrypted at rest.

**When to use:** Offer it alongside magic link/OTP as an alternative sign-in path for users who prefer an existing provider account.

**Capabilities:** oauth sign-in

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/oauth-sign-in)

**Needs:** required external-api, relational-db · conditional key-value-store (when sessions must be revoked across instances (the revocation list is shared)) · v10r's implementation uses email-delivery

## Avoid when

- You need the provider's API on the user's behalf: these grants ask for identity scopes only

## Alternatives

- **Email link or code** — prefer when users may lack a provider account, or no third party should learn of the sign-in

## Docs

- `docs/blueprint/auth.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/auth) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/auth))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/auth/oauth-sign-in.pglite.test.ts` — verifies (passed, current) · covers answer-belongs-to-browser, return-stays-on-site, link-only-from-inside (partly), tokens-encrypted (partly), identity-scopes-only · claims: The callback refuses a made-up or replayed state and a different browser; a return address on another site is refused; a provider sign-in never enters an existing account by its matching address; the provider token is stored encrypted. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/oauth-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/oauth-sign-in.pglite.test.ts))
- db-test `src/lib/server/auth/messenger-sign-in.pglite.test.ts` — verifies (passed, current) · covers answer-belongs-to-browser, link-only-from-inside · claims: A forged identity token opens no account, and an account without an address gets a placeholder that nobody can sign in with. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/messenger-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/messenger-sign-in.pglite.test.ts))
- db-test `src/lib/server/auth/ways-in.pglite.test.ts` (2 selected test groups) — verifies (passed, current) · covers link-only-from-inside · claims: The last way in besides email cannot be removed. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/ways-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/ways-in.pglite.test.ts))

## Proof

- [`/showcases/auth/authn`](https://www.v10r.dev/showcases/auth/authn)

## Invariants

- `answer-belongs-to-browser` [verified] The provider’s answer counts only in the browser that started, with the state it was given, and once.
- `return-stays-on-site` [verified] A return address on another site is refused.
- `link-only-from-inside` [verified] A provider account joins an existing one only from inside it, never by a matching email address.
- `tokens-encrypted` [partially verified] The provider’s tokens are stored encrypted.
- `identity-scopes-only` [verified] The request asks for identity scopes and nothing else.

## Emulation notes

- Register one callback address per environment. Preview addresses change with every build, so sign-in by a provider usually works only on the fixed ones.
- Keep the provider’s own user id as the key. An email address can change hands.
- If you never call the provider’s API, do not store its tokens at all.
- Keep a second way in. A visitor who loses the provider account otherwise loses yours.
- A provider may give no email address, or one it has not verified. Store a random address under `.invalid`, let no sender use it, and lead that person to a second way in right after sign-up.

## Relationships

**References (context only, never a step)**

- [Passwordless auth](passwordless-auth.md) — Another sign-in method on the same session layer; either works alone.
- [Crossing contract](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/crossing-contract.md) — Its crossing: what goes to a sign-in provider and back, and what stops a forged answer.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `oauth-sign-in` in `pattern-library/registry.json`._
