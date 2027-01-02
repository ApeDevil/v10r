# Crossing contract

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Crossings · **Tier:** deep · **Maturity (derived):** demonstrated · 4/7 invariants verified, 3 partial · **Risk:** medium — a complete list can be mistaken for a safe system; the gate shows that every crossing was considered, not that its protection holds

Every point where data passes between two parties that do not automatically trust each other is declared once, as typed data, with the same seven security answers. An answer is enforced and names its code, decided, weak with its gap, or missing. A gate reads the server code and the browser's content security policy and fails when one opens a connection or accepts a secret that no contract declares.

**When to use:** Use when an application talks to more than a few other parties (databases, providers, webhooks, agents, own services, devices) and nobody can say how many there are or what protects each one.

**Capabilities:** crossing inventory · seven answers per crossing · undeclared connection gate · secure connection review · post-quantum key exchange status

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/crossing-contract)

## Avoid when

- One or two connections that everybody on the project knows: a paragraph in the README is enough
- A certificate or an auditor asks for a control framework: this list can feed one and does not replace it
- No test can read the code that opens connections: without the gate the list is a document that goes out of date

## Alternatives

- **A data-flow diagram in a threat model** — prefer when a team wants to think about a system once, before much of it is built
- **An outgoing proxy or a service mesh that allows only listed hosts** — prefer when the platform can enforce it at run time; it blocks what nobody listed and does not say why a crossing is safe
- **A typed declaration of what an operation costs** — prefer when the question is what a connection spends, not what protects it

## Docs

- `docs/blueprint/communication/crossings.md` — The contract, how to add a crossing, what the gate catches and what it cannot show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/crossings.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/crossings.md))
- `docs/foundation/secure-by-design.md#crossings` — What a crossing, its contract and a transport proof are ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/secure-by-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/secure-by-design.md))
- `docs/blueprint/communication/transport-proof.md` — How a key exchange is measured, and what a result does not show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/transport-proof.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/transport-proof.md))

## Code

- `src/lib/server/crossings/crossing-contract.ts` — The type: seven questions, four kinds of answer, key exchange apart ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossing-contract.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossing-contract.ts))
- `src/lib/server/crossings/own-service-crossings.ts` — The shortest example: one crossing with weak answers left in ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/own-service-crossings.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/own-service-crossings.ts))
- `src/lib/server/crossings/crossing-scan.ts` — What counts as opening a connection or accepting a secret, and the packages a person judged ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossing-scan.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossing-scan.ts))
- `src/lib/server/crossings/crossings.gate.test.ts` — Compares the list with the code, and plants each kind of violation ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossings.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossings.gate.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/crossings/crossings.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers every-crossing-declared (partly), enforcer-exists (partly), no-stale-declaration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossings.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossings.gate.test.ts))
- unit-test `src/lib/server/crossings/crossings.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers seven-answers, gap-written-down, enforcer-exists (partly), key-exchange-by-source (partly) · claims: The words of the contracts name no host, setting or file. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossings.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossings.gate.test.ts))
- unit-test `src/lib/server/crossings/crossings.gate.test.ts` (1 selected test group) — verifies (passed, current) · covers gate-seen-to-fail, every-crossing-declared (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossings.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossings.gate.test.ts))
- unit-test `src/lib/server/crossings/crossings.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The list loads no server code, package or setting and survives being written to a file, so a static page can show it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/crossings/crossings.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/crossings/crossings.gate.test.ts))
- browser-test `tests/browser/crossings-showcase.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: The showcase shows the seven answers of a crossing with its weak and unknown ones, and each attack on a message works without its protection and fails with it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/crossings-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/crossings-showcase.spec.ts))

## Proof

- [`/showcases/crossings`](https://www.v10r.dev/showcases/crossings) — The list as a map, and attacks a visitor can try

## Invariants

- `every-crossing-declared` [partially verified] A new outgoing connection, accepted secret or host the browser may reach fails the build until a contract declares it.
- `seven-answers` [verified] Every contract answers all seven questions, in the same order; none is left out.
- `gap-written-down` [verified] An answer that is weak or missing states its gap.
- `enforcer-exists` [partially verified] An answer called enforced names the code that enforces it, and that code exists.
- `no-stale-declaration` [verified] A declaration whose code is gone, or no longer does what was declared, fails the build.
- `key-exchange-by-source` [partially verified] Key exchange is measured with its date, stated by the provider with its source, or unknown; an offer by the provider is never written as a measurement.
- `gate-seen-to-fail` [verified] Each kind of violation the gate looks for is planted and seen to fail.

## Emulation notes

- Begin with the scan, not with the list: let it print what your server opens and accepts, then write one contract for each. What you would have written from memory will be shorter.
- Write weak and missing where that is true. A list in which every answer is enforced on the first day was not written honestly.
- Judge each package once: does it open connections by itself? An unknown package stops the build, and an update of a known one can still change the answer.
- The gate shows that a protection is named, not that it is strong enough. Each answer needs its own test, and a risk that matters needs someone from outside.
- Call a connection post-quantum only after a dated measurement of that connection. An offer by both ends does not show what they agreed on.

## Relationships

**References (context only, never a step)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — The seven questions each contract answers, and why they come in this order.
- [Resource-consumption contract](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-consumption-contract.md) — The same construction for cost: a typed declaration beside the code and a gate that holds it true.

**Applies (principles to review the work against)**

- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Postgres client and connection](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/postgres-connection.md)
- [Neo4j connection](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/neo4j-connection.md)
- [OAuth sign-in](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/oauth-sign-in.md)
- [Channel providers](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/notification-channels.md)
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md)
- [Transport proof](transport-proof.md)
- [Replaceable cryptography](replaceable-cryptography.md)
- [Caller identity](caller-identity.md)
- [Device link](device-link.md)
- [Signed update](signed-update.md)


---

_Machine-readable record: `crossing-contract` in `pattern-library/registry.json`._
