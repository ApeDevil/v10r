---
title: "Device link"
description: "A remote opens the garage door, and nobody who listens in can."
category: "Devices"
---

# Device link

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Devices · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 not-run) · 0/7 invariants verified, 7 partial · **Risk:** high — a home-made protocol that passes its own tests is still unreviewed; a live relay, jamming and a stolen remote are not stopped

A remote control and a garage door recognise each other over a radio that anyone can hear, send on and disturb. Each remote has its own key from a deliberate pairing. Messages are encrypted, sealed, numbered and dated, and each session adds a fresh hybrid key exchange. An attacker in the same Rust library shows what happens when one protection is missing. It is a teaching model without an outside review.

**When to use:** Use to understand or design how two small devices talk without a server in between: a remote and a door, a sensor and its hub.

**Capabilities:** device pairing · secure radio messages · replay protection · forward secrecy between devices · attack simulation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/device-link)

**Needs:** v10r's implementation uses wasm-toolchain

## Avoid when

- You are about to build a real lock, gate or alarm: take a reviewed protocol and have the product reviewed
- The devices already speak a standard with its own security, such as Matter or Bluetooth LE Secure Connections
- Both sides are on the internet and can use TLS

## Alternatives

- **A reviewed standard: Matter, Bluetooth LE Secure Connections, or TLS with a shared key** — prefer when you build a product
- **A rolling code, as in many garage remotes** — prefer when never for something new: a blocked message can be used later

## Docs

- [docs/blueprint/communication/device-link.md](/docs/blueprint/communication/device-link) — Eight attacks in everyday words, the protocol, the audit state of each crate, what the tests cannot show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/device-link.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/device-link.md))

## Code

- `crates/device-link/src/` — Pairing, sessions, messages and the simulated attacker ([GitHub](https://github.com/ApeDevil/v10r/tree/main/crates/device-link/src) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/crates/device-link/src))
- `src/lib/device-link/simulated-garage.ts` — The same library in a browser, step by step ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/device-link/simulated-garage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/device-link/simulated-garage.ts))
- `src/lib/showcases/crossings/garage-attacks.ts` — The attacks as the showcase plays them ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/showcases/crossings/garage-attacks.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/showcases/crossings/garage-attacks.ts))
- `scripts/device-link/build.sh` — Checks the crate and compiles it to WebAssembly ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/device-link/build.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/device-link/build.sh))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/device-link/simulated-garage.test.ts` — partially verifies (passed, current) · covers paired-devices-only (partly), changed-or-forged-refused (partly), repeated-or-late-refused (partly), only-the-pair-reads (partly), loss-locks-nobody-out (partly), one-key-per-device (partly), old-recordings-stay-closed (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/device-link/simulated-garage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/device-link/simulated-garage.test.ts))
- unit-test `src/lib/device-link/wasm-manifest.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The committed WebAssembly was built from today's sources by a script that first runs every Rust check. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/device-link/wasm-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/device-link/wasm-manifest.test.ts))
- browser-test `tests/browser/crossings-showcase.spec.ts` — supports claims only (passed, current; covers no invariant) · claims: On the showcase page three attacks on the garage work without their protection and fail with it, and the door shows it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/crossings-showcase.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/crossings-showcase.spec.ts))
- workflow-run `crates/device-link/tests/attacks.rs` — not executed · covers loss-locks-nobody-out, old-recordings-stay-closed, changed-or-forged-refused, repeated-or-late-refused ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/device-link/tests/attacks.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/device-link/tests/attacks.rs))
- workflow-run `crates/device-link/tests/household.rs` — not executed · covers one-key-per-device, paired-devices-only (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/device-link/tests/household.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/device-link/tests/household.rs))

## Proof

- [`/showcases/crossings`](/showcases/crossings) — Attack the garage door yourself

## Invariants

- `paired-devices-only` [partially verified] Only a device that holds a pairing key gets a session, and pairing needs a deliberate act at the door.
- `changed-or-forged-refused` [partially verified] A forged or changed message is refused.
- `repeated-or-late-refused` [partially verified] A message that was heard before, or that arrives more than two seconds late, is refused.
- `only-the-pair-reads` [partially verified] Somebody who only listens learns no command.
- `loss-locks-nobody-out` [partially verified] Lost messages never lock out a paired remote.
- `one-key-per-device` [partially verified] Each remote has its own key and is removed alone.
- `old-recordings-stay-closed` [partially verified] Keys stolen after a session do not open what was recorded during it.

## Emulation notes

- Write the attacker first. A protection whose removal changes nothing in a test is not shown to do anything.
- Let one clock count, the door's. The remote's view of time may make a good message too old, never a late one fresh.
- Use two commands, open and close. A toggle does the opposite when it arrives twice.
- Nobody outside has reviewed the protocol, ML-KEM has no independent audit, and nothing ran on real hardware.
- For one person: learn from the attacks, then build on a standard. Your own protocol is the part that nobody will check for you.

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — The same seven questions between two devices instead of a browser and a server.
- [Signed update](/docs/pattern-library/signed-update) — The same door also has to check new firmware before it runs.
- [Replaceable cryptography](/docs/pattern-library/replaceable-cryptography) — Why there is one set of algorithms and a version number, and no second choice.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Referenced by**

- [Signed update](/docs/pattern-library/signed-update)


---

_Machine-readable record: `device-link` in `pattern-library/registry.json`._
