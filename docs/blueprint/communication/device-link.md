---
draft: true
description: "How a remote control and a garage door recognise each other, and what stops an attacker who hears everything."
---

# Device link: a remote and a garage door an attacker cannot fool

> **This is a teaching model.** Nobody should build a real lock, gate or alarm from it without an
> independent security review. Neither the protocol nor this code has had one.

A remote control tells a garage door to open. Anyone nearby can hear the radio, send on it and
disturb it. The library `crates/device-link` shows what the door needs to know before it moves, and
an attacker in the same library shows what happens when one of those protections is missing.

A temperature sensor and its home hub use the same protocol. Only the payload differs.

## The attacks

Each attack runs twice in `crates/device-link/tests/attacks.rs`, for both examples: once with only
its protection switched off, where it succeeds, and once with everything on, where it fails.

| The attacker… | In everyday words | What stops it | Name in the code |
|---|---|---|---|
| listens | Someone in the street hears "open" and knows you are home | The message is encrypted | `Secrecy` |
| forges | A stranger says "I am your remote" | Only a device that holds the pairing key gets a session | `Authentication` |
| replays | They record your "open" and play it again | The door remembers the number of the last message and takes only higher ones | `ReplayMemory` |
| changes | They turn your "close" into "open" on its way | A seal covers the whole message and breaks with any change | `Integrity` |
| delays | They block your "open", keep it, and use it when you have left | Each message says when it was sent, and the door ignores it after two seconds | `Freshness` |
| drops | They block one message so your remote never works again | The door accepts gaps in the numbers, and a remote that hears nothing starts afresh | `LossTolerance` |
| pairs secretly | They hold their own remote to your door | Somebody has to press the button on the door first | `PairingConsent` |
| steals the key later | They recorded for months, then take the key from your remote | Each session used extra secrets that both devices have since erased | `FreshExchange` |

Blocking a message and using it later is how
[RollJam](https://threatpost.com/gone-in-less-than-a-second/114154) beat remotes with changing codes
in 2015. A counter alone does not help, because the door never saw the blocked message.

## How it works

1. **Pair.** A person presses the button on the door and holds the remote against its contact. The
   door makes a random 32-byte key for this remote alone. The key passes over the contact, never by
   radio. One press pairs one device and lasts 30 seconds.
2. **Hello and welcome.** At the first press the remote sends fresh public values, sealed with the
   pairing key. The door answers with its own and with the time on its clock.
3. **Command.** The remote sends "open" or "close", encrypted, numbered and dated by the door's clock.
4. **Receipt.** The door confirms. Without a receipt within a second, the next press starts at step 2.

A session lasts ten minutes at most. Then both devices erase its keys. A remote that is lost is
removed at the door by itself; the others keep working.

| Message | Direction | Bytes |
|---|---|---|
| Hello | remote to door | 1,254 |
| Welcome | door to remote | 1,166 |
| Payload (the command) | remote to door | 50 |
| Receipt | door to remote | 38 |

### Choices worth copying

- **The door's clock is the only one that counts.** The remote measures how long ago it heard the
  welcome. If that welcome was held back, the remote's commands look older than they are, so a wrong
  estimate refuses a good message and never accepts a late one.
- **A press does not wait.** When the welcome comes later than a second, the remote forgets the press.
  Otherwise an attacker could hold the welcome back and choose when the door opens.
- **A new session replaces the old one only after its first genuine command.** An old hello played
  again therefore cannot end a running session.
- **Open and close are two commands.** A single "toggle" would do the opposite when sent twice.
- **No second choice of algorithm.** There is one set. A message of another version is refused, so
  nobody can talk the devices down to something weaker.

## The fresh exchange

Each session mixes three secrets: the pairing key, a fresh X25519 secret and a fresh ML-KEM-768
secret. X25519 is well tested but a large quantum computer would break it. ML-KEM-768 is meant to
withstand that but is younger. An attacker has to break both, and needs the pairing key as well.

`HKDF-SHA-256` joins them, with the pairing key as salt and the ML-KEM secret before the X25519
secret, the order [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024.html) uses for X25519MLKEM768
in TLS 1.3. The result is bound to every byte of the hello and the welcome. The shape follows TLS 1.3 with a
shared key; it is not TLS, and the combination is this project's own.

The tests steal the keys of both devices after a session and try every recorded message with them.
They also give the attacker one half of the exchange, which is not enough, and then both, which is.

## Libraries

v10r implements no cryptographic algorithm. Versions are pinned in `Cargo.toml` and `Cargo.lock`.
Checked 2027-01-02:

| Crate | Used for | Independent audit |
|---|---|---|
| `chacha20poly1305` 0.11.0 | Encrypting and sealing messages | One, [by NCC Group in 2020](https://web.archive.org/web/20200606025324/https://research.nccgroup.com/2020/02/26/public-report-rustcrypto-aes-gcm-and-chacha20poly1305-implementation-review/), of an earlier version: no significant findings |
| `x25519-dalek` 3.0.0 | X25519 | [Quarkslab, 2019](https://blog.quarkslab.com/security-audit-of-dalek-libraries.html), looked at it only briefly and mainly at `curve25519-dalek` beneath it, both in earlier versions: no critical findings |
| `ml-kem` 0.3.8 | ML-KEM-768 | **None.** Its README says it "has never been independently audited" |
| `hkdf` 0.13.0, `hmac` 0.13.0, `sha2` 0.11.3 | Deriving keys, sealing hello and welcome | None found |
| `rand_core` 0.10.1, `zeroize` 1.9.2 | The interface for random numbers, erasing keys | None found |
| `chacha20` 0.10.2 | Repeatable random numbers, in the simulation only | The NCC Group audit above |

An audit of an earlier version says little about the changes since. On the same day no open entry of the
[RustSec advisory database](https://github.com/RustSec/advisory-db) applied to a pinned version.

## On a small device

The library runs without an operating system and without a heap (`no_std`), and holds up to eight
paired devices. The device supplies two things: a clock that only moves forward, and a
cryptographically secure random number generator. With a weak generator nothing here holds.

Protections can be switched off only with the feature `simulation`. A build for a device has no such
switch. The hello is large for a slow radio, so a battery sensor should send several readings per
session.

## Use it in the browser

`src/lib/device-link/` loads the same Rust code as WebAssembly (86 KB, 37 KB compressed), only when
asked:

```ts
import { openSimulatedGarage } from '#lib/device-link/index.ts';

const garage = await openSimulatedGarage(['Freshness']);
garage.pressPairingButton();
const remote = garage.pair();
```

Nothing happens by itself. `press` puts a message on the radio, `deliver` lets it arrive, and
`advance` lets time pass. Not delivering is the attack "drop"; delivering later or twice is "delay"
or "replay". `swapOpenAndClose`, `forge`, `pairSecretly`, `stealKeys` and `eavesdrop` are the others.
Each step returns what came of it or the door's reason for refusing, and `snapshot` shows the door,
the remotes and every message with its real bytes. Call `close` at the end to release the memory.

## Build

`bash scripts/device-link/build.sh` checks the crate (format, lints, tests, a build for a
Cortex-M4 without an operating system), compiles it in a pinned Rust container and writes
`src/lib/device-link/wasm/`. Run it after every change to the crate and commit the output.
`wasm-manifest.test.ts` compares hashes in `bun run validate`, so a change without a new build fails
there; it trusts the script and does not compile Rust itself. Loading and Content Security Policy
work as in [WebAssembly (Rust)](../architecture/wasm.md).

In a cloud session start `dockerd` first and hand the container the proxy through `CONTAINER_ARGS`
(`--network host`, `HTTPS_PROXY`, and the proxy's certificate as `SSL_CERT_FILE` and
`CARGO_HTTP_CAINFO`).

## What the tests cannot show

- **A live relay.** Two attackers who carry the radio between you and the door within two seconds make
  the door believe you are near. Stopping that takes measured distance, such as ultra-wideband.
- **Jamming.** Whoever drowns out the radio stops the door from hearing anything. They cannot open it.
- **Presence.** Messages show the device's number, their time and their length to everyone.
- **A stolen remote.** It opens the door until somebody removes it. Keys taken during a session also
  open that session.
- **Repeated hellos.** An old hello makes the door calculate an answer each time. That costs battery
  and can spoil a session that is just starting; the next press repairs it.
- **Physical attacks.** Nothing here protects the chip against opening, measuring or disturbing it.
- **The strength of the algorithms.** The tests show that the code needs each secret, not that
  nobody can calculate it.
- **The protocol as a whole.** It was tested against the attacks listed here and has no formal proof.
