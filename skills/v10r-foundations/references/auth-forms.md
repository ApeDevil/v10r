# Auth forms

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** medium — authentication flow, delegated to Better Auth client

Sign-in forms built directly on the Better Auth client instead of Superforms, since Better Auth already handles rate limiting and token validation: OAuth and passkey lead, an emailed code is the fallback the user opens.

**When to use:** Use for any authentication entry point (email login, OTP verification, OAuth) instead of wiring the flow through Superforms.

**Capabilities:** passwordless login · oauth forms

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/auth-forms)

**Needs:** required email-delivery (via passwordless-auth), relational-db (via passwordless-auth)

## Avoid when

- The app sits behind a company sign-in page: redirect there and build no form

## Alternatives

- **Schema-validated form posted to your own action** — prefer when the sign-in logic is yours and not an auth library’s

## Docs

- `docs/blueprint/auth.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/auth-client.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/auth-client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/auth-client.ts))
- `src/routes/[[locale=locale]]/auth/login/+page.svelte` — Email, passkey and OAuth entry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/login/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/login/+page.svelte))
- `src/routes/[[locale=locale]]/auth/verify/+page.svelte` — Code entry, resend and a changed address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/verify/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/verify/+page.svelte))
- `src/lib/components/primitives/one-time-code-input/` — One input, one drawn box per digit ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/one-time-code-input) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/one-time-code-input))
- `src/routes/[[locale=locale]]/auth/login/+page.server.ts` — Checks the return address ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/login/+page.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/login/+page.server.ts))
- `src/lib/utils/safe-path.ts` — The address check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/safe-path.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/safe-path.ts))
- `src/lib/continue-after-sign-in.ts` — Page or outside request: how the browser leaves ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/continue-after-sign-in.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/continue-after-sign-in.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/one-time-code-input.spec.ts` (1 selected test group) — verifies (passed, current) · covers code-entry-takes-a-paste ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/one-time-code-input.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/one-time-code-input.spec.ts))
- unit-test `src/lib/utils/safe-path.test.ts` (1 selected test group) — partially verifies (passed, current) · covers return-stays-on-site (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/safe-path.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/safe-path.test.ts))
- unit-test `src/lib/server/auth/authorization-request.test.ts` (1 selected test group) — partially verifies (passed, current) · covers outside-request-resumes (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-request.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-request.test.ts))
- db-test `src/lib/server/auth/email-sign-in.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers server-decides (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts))

## Proof

- [`/showcases/forms/auth`](https://www.v10r.dev/showcases/forms/auth)

## Invariants

- `return-stays-on-site` [partially verified] After sign-in the visitor goes only to an address on this site; any other return address is replaced by the account page.
- `outside-request-resumes` [partially verified] A sign-in that an outside application asked for goes back to exactly that request, query included.
- `code-entry-takes-a-paste` [verified] A pasted or autofilled one-time code fills the whole code, and only digits are kept.
- `server-decides` [partially verified] Expiry, wrong guesses and sending limits are decided by the auth server; the form only shows the answer.

## Emulation notes

- The address check runs again where the redirect happens, on the login page and on the code page. Checking it only where the link is written leaves an open redirect.
- Answer a known and an unknown address with the same words. A “no such account” message on the form undoes what the server hides.
- Draw the boxes over one real input. Six inputs that each accept one character lose the rest of a paste or of a phone’s one-time-code suggestion, so test with both.
- With another auth library keep the two pages (ask for the address, enter the code) and swap the client calls.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/passwordless-auth.md) — The forms drive the magic-link, OTP and OAuth flows of the auth layer directly.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](component-system.md) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `auth-forms` in `pattern-library/registry.json`._
