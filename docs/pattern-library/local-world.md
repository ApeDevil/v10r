---
title: "Local world"
description: "Runs the whole app on one machine with invented people, cut off from the outside."
category: "Truth & Evidence"
---

# Local world

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 not-run) · 0/5 invariants verified, 3 partial · **Risk:** low — a development tool outside the product; the danger is a run that reaches real services, which the two refusals guard

One command starts the whole app on one machine with a throwaway database and key-value store, reachable from nowhere else, and fills it with signed-in people who have a past. The app keeps its production drivers and is told nothing. Scripts, browsers and AI users can then do everything a visitor or an administrator does, without a cloud account, a quota or a real person's data.

**When to use:** Use when a check needs the running app with sign-in, stored data and limits that count, and the hosted database is out of reach, metered or shared. Also when a feature behaves differently for old accounts, new members or administrators.

**Capabilities:** app started with throwaway services · isolation from the network · people with a past · test ground outside the product

[Explore its composition, dependencies, evidence and adoption plan](/ontology/local-world)

**Needs:** v10r's implementation uses key-value-store, relational-db

## Avoid when

- One module or one query is in question: a unit test or an in-process database answers in a second
- The question is about the hosted service itself: its sleep, quota, network distance or production data

## Alternatives

- **an in-process database per test file (`testing-infrastructure`)** — prefer when the guarantee sits in server code and no browser or second process takes part
- **a branch of the hosted database** — prefer when production's own data or the provider's behaviour is the subject, and its quota allows it
- **containers for each service (Docker Compose, Testcontainers)** — prefer when the machine runs containers and the app can be pointed at other addresses by configuration alone

## Docs

- [docs/foundation/development-environment.md#the-local-world-database-redis-and-signed-in-people-in-the-cloud](/docs/foundation/development-environment) — What runs there and what still does not ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/development-environment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/development-environment.md))

## Code

- `scripts/local-world/README.md` — Commands, parts and limits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/README.md))
- `scripts/local-world/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/scripts/local-world) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/scripts/local-world))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `scripts/local-world/refusal.test.ts` — partially verifies (passed, current) · covers nothing-leaves-the-machine (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/refusal.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/refusal.test.ts))
- unit-test `scripts/local-world/outside-addresses.test.ts` — partially verifies (passed, current) · covers nothing-leaves-the-machine (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/outside-addresses.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/outside-addresses.test.ts))
- unit-test `scripts/local-world/test-seed.test.ts` — partially verifies (passed, current) · covers test-ground-stays-out (partly), app-is-not-told (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/test-seed.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/test-seed.test.ts))
- unit-test `scripts/local-world/workers-ai-address.test.ts` — partially verifies (passed, current) · covers app-is-not-told (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/workers-ai-address.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/workers-ai-address.test.ts))
- workflow-run `scripts/local-world/start.ts` — not executed · covers people-without-outside-service (partly), same-command-recovers (partly) · claims: A sixth comment was refused by a limit counted in the local Redis. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/local-world/start.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/local-world/start.ts))

## Invariants

- `nothing-leaves-the-machine` [partially verified] It refuses to start while a variable names an address outside the machine, and every process of the running app refuses a connection that leaves it.
- `app-is-not-told` [partially verified] The app runs its production drivers against the local servers; no switch in its own source knows the local world.
- `test-ground-stays-out` [partially verified] Pages and data types made for testing are laid over a copy of the source and exist in no deployment.
- `people-without-outside-service` [not verified] People are created with an age of account and of membership and a valid session, an administrator among them, without mail or a sign-in provider.
- `same-command-recovers` [not verified] The start command also works a second time and after its services were killed; one more command removes everything.

## Emulation notes

- Another project supplies three things: how to start its database and other services on the machine, how to write a signed-in person with an age into them, and the list of its variables that can hold an address.
- Refuse twice: read the configuration before starting, then guard the running processes. A forgotten key in the shell is caught by the first, an address inside a library by the second.
- Bridge below the driver instead of adding a test mode to the app. A switch in the product is one more thing that can be wrong in production.
- Run from a copy of the source, so builds, generated files and test pages never touch the checkout.
- Offer the production build too. Times on a dev server say nothing.
- Name what does not run there: in v10r mail, provider sign-in, AI answers, search by meaning, the graph and file storage.

## Relationships

**References (context only, never a step)**

- [Testing infrastructure](/docs/pattern-library/testing-infrastructure) — The faster lanes to use first; the local world is for what needs the running app.
- [Voice input](/docs/pattern-library/voice-input) — Its sound check runs on the local world without any simulated users, with a transcriber on the same machine.

**Built on by**

- [Testing with simulated users](/docs/pattern-library/testing-with-simulated-users)


---

_Machine-readable record: `local-world` in `pattern-library/registry.json`._
