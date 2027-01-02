---
title: "Signed update"
description: "A device checks who made an update before it installs it."
category: "Devices"
---

# Signed update

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Devices · **Tier:** deep · **Maturity (derived):** implemented (health: 5 not-run) · 0/7 invariants verified · **Risk:** high — whoever holds the release key is trusted by every device; the format is home-made and unreviewed

A device or a person checks who made a release before running it. The maker signs a list of file checksums with two signatures, ML-DSA-65 and ECDSA on P-384, and both must be right. A changed file, another product, an unknown key or an older version is refused. Keys can be replaced on devices in use, and an owner can add a key of their own.

**When to use:** Use when you ship firmware or a program that is downloaded through places you do not control, and that must stay updatable for years.

**Capabilities:** release signing · firmware update check · downgrade protection · signing key replacement · owner key

[Explore its composition, dependencies, evidence and adoption plan](/ontology/signed-update)

## Avoid when

- A store, a package registry or the operating system already signs and checks your releases
- You can run The Update Framework: it is complete and reviewed
- Nobody can keep a root key offline: losing it ends all updates

## Alternatives

- **The Update Framework or Sigstore** — prefer when several people release, or an outside review is required
- **A checksum beside the download** — prefer when only damage in transfer matters; whoever swaps the file swaps the checksum too
- **A provenance record of how a file was built** — prefer when the question is where a file came from, not whether a device may run it

## Docs

- [docs/blueprint/communication/signed-updates.md](/docs/blueprint/communication/signed-updates) — What is signed and refused, replacing a key, an open device, the audit state of each crate, what the checks cannot show ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/communication/signed-updates.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/communication/signed-updates.md))

## Code

- `crates/signed-update/src/` — The library, and the command-line tool ([GitHub](https://github.com/ApeDevil/v10r/tree/main/crates/signed-update/src) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/crates/signed-update/src))
- `crates/signed-update/tests/` — Each refusal by name ([GitHub](https://github.com/ApeDevil/v10r/tree/main/crates/signed-update/tests) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/crates/signed-update/tests))
- `scripts/signed-update/check.sh` — Runs every check and writes down which files passed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/signed-update/check.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/signed-update/check.sh))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `scripts/signed-update/check-manifest.test.ts` — not executed · claims: Every file of the crate is the one that passed its format check, lints, Rust tests and a build for a small processor. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/signed-update/check-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/signed-update/check-manifest.test.ts))
- workflow-run `crates/signed-update/tests/releases.rs` — not executed · covers both-signatures-needed, meant-for-this-device, never-older, changed-release-refused (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/signed-update/tests/releases.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/signed-update/tests/releases.rs))
- workflow-run `crates/signed-update/tests/release_directory.rs` — not executed · covers changed-release-refused (partly), private-key-stays-private (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/signed-update/tests/release_directory.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/signed-update/tests/release_directory.rs))
- workflow-run `crates/signed-update/tests/keys.rs` — not executed · covers key-replaced-in-use, owner-not-locked-out, private-key-stays-private (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/signed-update/tests/keys.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/signed-update/tests/keys.rs))
- workflow-run `crates/signed-update/tests/command_line.rs` — not executed · covers private-key-stays-private (partly) · claims: The walkthrough in the guide works as written. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/crates/signed-update/tests/command_line.rs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/crates/signed-update/tests/command_line.rs))

## Invariants

- `both-signatures-needed` [not verified] A release is accepted only when both signatures are right and made by a key the device trusts.
- `changed-release-refused` [not verified] A changed, missing or added file is refused, and so is a changed manifest.
- `meant-for-this-device` [not verified] A release for another product is refused.
- `never-older` [not verified] A release older than the installed one is refused; the installed one can be repaired.
- `key-replaced-in-use` [not verified] A device in use accepts a new release key signed by a root key it trusts, and refuses the old one from then on.
- `private-key-stays-private` [not verified] No command prints a private key, and none is created inside a repository or released.
- `owner-not-locked-out` [not verified] A device can trust its owner's key beside the maker's, and a key change by the maker does not remove it.

## Emulation notes

- Put two root keys on the device from the start and keep them in two places. A lost root key cannot be replaced from afar.
- Check the signature before reading the manifest, and the copy that will run, not the one that was downloaded.
- Say openly whether the device accepts its owner's key, and ask for an act at the device before adding one.
- v10r does not sign its own releases with this, and it has not run on a real device. Both signature libraries have no independent audit.
- For one person: sign on a computer that is not the web server, and replace the release key once as a rehearsal before you ship.

## Relationships

**References (context only, never a step)**

- [Crossing contract](/docs/pattern-library/crossing-contract) — Protect and Replace for a file that reaches the device long after it was sent.
- [Device link](/docs/pattern-library/device-link) — The same garage door, listening to its remote.
- [Replaceable cryptography](/docs/pattern-library/replaceable-cryptography) — Two signatures and keys with ids: one algorithm can fall without ending the updates.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — A new connection, secret, endpoint or kind of stored personal data answers its seven questions first.

**Referenced by**

- [Device link](/docs/pattern-library/device-link)


---

_Machine-readable record: `signed-update` in `pattern-library/registry.json`._
