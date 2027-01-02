# Account setup as a small game

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** demonstrated · 0/6 invariants verified, 6 partial · **Risk:** low: it adds no way in of its own. A test message is one more request to a chat service per press, bounded per person. Real Telegram and Discord accounts and a real phone have not been tried here yet.

Three steps that make an account safe without email, shown as a ring that fills: a passkey, recovery codes and one linked channel. Progress is read from what the account has, so a lost factor opens its step again. A linked channel counts only after its service accepted a test message, which shows what a real alert looks like. The invitation can be hidden and never pushes.

**When to use:** Use when people can enter an account in several ways and should secure it themselves, without being forced and without a guide. It needs at least two of the three: passkeys, recovery codes, a channel that alerts reach.

**Capabilities:** account setup · test message after linking a channel · progress read from the account · dismissible invitation · chat reach check

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/account-setup)

**Needs:** required email-delivery (via passwordless-auth), relational-db · conditional external-api (when Telegram or Discord is offered as a channel; or when alerts go to a chat or a browser and chat channels are enabled (Telegram bot API, Discord))

## Avoid when

- A step is mandatory before the account may be used: then it is a form, and calling it a game misleads
- The account protects nothing worth a second way in
- You want points, streaks or rankings to bring people back: this pattern leaves them out on purpose

## Alternatives

- **A plain checklist that links to the settings pages** — prefer when the steps already work well where they are and only need to be found
- **A required step during sign-up** — prefer when a rule or a contract demands a second factor for everyone

## Docs

- `docs/blueprint/security/account-setup.md` — The steps, the two stored facts, the test message, what Discord needs, and what was not tried ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/security/account-setup.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/security/account-setup.md))

## Code

- `src/lib/account-setup/account-setup.ts` — accountSetup: the steps, derived from what the account has ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/account-setup/account-setup.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/account-setup/account-setup.ts))
- `src/lib/account-setup/setup-copy.ts` — The words, resolved for one language on the server ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/account-setup/setup-copy.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/account-setup/setup-copy.ts))
- `src/lib/components/account/AccountSetupCard.svelte` — The card; the account page and the showcase both show this one ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/account/AccountSetupCard.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/account/AccountSetupCard.svelte))
- `src/lib/components/account/SetupRing.svelte` — The ring, decoration only ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/account/SetupRing.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/account/SetupRing.svelte))
- `src/lib/components/account/RaptorBadge.svelte` — The artwork to replace with your own ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/account/RaptorBadge.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/account/RaptorBadge.svelte))
- `src/lib/server/notifications/channel-test.ts` — sendChannelTest: one message, its answer, never a throw ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channel-test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channel-test.ts))
- `src/lib/server/notifications/channel-reach.ts` — Whether a linked chat takes messages, by its service's last answer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channel-reach.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channel-reach.ts))
- `src/lib/server/notifications/offered-channels.adapter.ts` — Only the channels that this deployment can send on ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/offered-channels.adapter.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/offered-channels.adapter.ts))
- `src/routes/[[locale=locale]]/account/overview/_components/AccountSetup.svelte` — The real moves behind the card ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/account/overview/_components/AccountSetup.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/account/overview/_components/AccountSetup.svelte))
- `src/lib/showcases/account-setup/pretend-account.ts` — The pretend moves behind the same card ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/account-setup/pretend-account.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/account-setup/pretend-account.ts))
- `src/routes/[[locale=locale]]/(public)/showcases/account-setup/+page.svelte` — The showcase ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/showcases/account-setup/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/showcases/account-setup/+page.svelte))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/account-setup/account-setup.test.ts` — partially verifies (passed, current) · covers progress-from-the-account (partly), accepted-not-linked (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/account-setup/account-setup.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/account-setup/account-setup.test.ts))
- db-test `src/lib/server/notifications/channel-test.pglite.test.ts` — partially verifies (passed, current) · covers accepted-not-linked (partly), refusal-is-said (partly), message-shows-its-rule (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/channel-test.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/channel-test.pglite.test.ts))
- db-test `src/routes/[[locale=locale]]/account/overview/account-setup.pglite.test.ts` — partially verifies (passed, current) · covers progress-from-the-account (partly), refusal-is-said (partly), invitation-not-demand (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/account/overview/account-setup.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/account/overview/account-setup.pglite.test.ts))
- browser-test `tests/browser/account-setup-showcase.spec.ts` — partially verifies (passed, current) · covers progress-from-the-account (partly), refusal-is-said (partly), said-in-text (partly) · claims: In Chromium, a signed-out visitor finishes all three steps, breaks two of them again and fits a phone's width in three languages, and the page sends nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/account-setup-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/account-setup-showcase.spec.ts))

## Proof

- [`/showcases/account-setup`](https://www.v10r.dev/showcases/account-setup) — Play the three steps, then block the bot and watch the ring open

## Invariants

- `progress-from-the-account` [partially verified] Progress is derived from what the account has at that moment and never stored, so a step that comes undone opens again.
- `accepted-not-linked` [partially verified] A linked channel counts only after its service accepted a message. Linking another account starts over.
- `refusal-is-said` [partially verified] When a service refuses the message, the step says so in plain words with what helps, the link stays, and the test can be sent again.
- `message-shows-its-rule` [partially verified] The test message carries no link and no code request, and says that a real alert never does either.
- `invitation-not-demand` [partially verified] The invitation can be hidden, stays hidden on every device, blocks nothing and comes back only on request.
- `said-in-text` [partially verified] The ring is decoration: the same progress stands beside it as text, and with reduced motion nothing moves.

## Emulation notes

- Derive the steps from the account in one pure function, and let the real page and a demo share the card.
- Store when a service first accepted a message on the link itself. Delivery logs expire, and the step would come undone with them.
- Send the test message in the request that links the channel and wait for the answer; a queue would leave the person guessing.
- Discord lets a bot write only to people who share a server with it. Offer the invitation before linking, and hide Discord where no invitation is set.
- Write each step as why, what happens next and what you never do. The last one is what people can hold a fake message against.
- Accepted is not read. Do not claim that somebody saw the message.
- Bring your own artwork and mascot, and keep the ring's state in text.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](passwordless-auth.md) — The account and the session that the steps are added to.

**Composes (constituents of its solution)**

- [Passkeys](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/passkeys.md) — conditional when the site offers passkeys: The first step, and the way in that a fake page cannot steal.
- [Channel providers](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/notification-channels.md) — conditional when alerts go to a chat or a browser: Sends the test message and says whether the service took it.

**References (context only, never a step)**

- [Web push channel](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/web-push.md) — The channel that needs no other account; one device at a time.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `account-setup` in `pattern-library/registry.json`._
