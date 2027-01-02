---
description: "How a device or a person checks who made a file before running it, and how the signing key is replaced."
---

# Signed updates: refuse what was changed on its way

> **Not reviewed by an outside expert.** Neither this design nor its code has had an independent
> security review. Get one before a real product depends on it.

A garage door downloads new firmware. The file passes servers, networks and perhaps a USB stick, and
any of them could swap it. The door needs to answer three questions before it runs the file: did its
maker make this, is it meant for this door, and is it newer than what runs now?

The library and command-line tool in `crates/signed-update` answer them. They work the same way for a
person who downloads a program.

## What gets signed

The maker lists every file of a release with its size and SHA-256 checksum in a **manifest**, together with the
product and a version number that only goes up. The maker signs the manifest, not each file. A change to any
file changes its checksum, and a change to the manifest breaks the signature.

The manifest carries two signatures over the same bytes, and **both must be right**:

| Signature | Why it is there |
|---|---|
| ML-DSA-65 | Meant to withstand a large quantum computer. The standard and its code are young |
| ECDSA on P-384 | Studied for decades. A large quantum computer would break it |

A forger has to break both. An update often outlives its signature by years: a door installed today may still
check updates in 2040, and its first key is built in at the factory.

P-384 and not Ed25519, because NIST's schedule of 2026-12-30 ends new use of Ed25519 after 2027 and of P-384
after 2032 ([overview](https://postquantum.com/pqc-migration-timelines/nist-cryptographic-transition-timeline/)).
Both dates bind US federal systems; here they are a planning aid. The same pair is one of the
combinations in the IETF's [draft for composite signatures](https://datatracker.ietf.org/doc/draft-ietf-lamps-pq-composite-sigs/).
The file format here is this project's own and does not follow that draft.

## What is refused

| Somebody… | The answer | Test |
|---|---|---|
| changes a file | `ChangedFile` | `a_changed_file_is_refused` |
| leaves a file out, or adds one | `MissingFile`, `UnlistedFile` | `a_changed_a_missing_and_an_added_file_are_refused` |
| changes the manifest | `WrongSignature` | `a_changed_manifest_is_refused` |
| removes one signature | `MissingSignature` | `each_missing_signature_is_refused` |
| breaks one algorithm but not the other | `WrongSignature` | `one_good_signature_does_not_make_up_for_a_wrong_one` |
| signs with their own key | `UnknownKey` | `an_unknown_key_is_refused` |
| sends the firmware of another product | `OtherProduct` | `a_manifest_for_another_product_is_refused` |
| sends an old version with a known hole | `OlderVersion` | `an_older_version_is_refused_and_the_installed_one_can_be_repaired` |
| lists a path such as `../../startup` | `UnsafePath` | `paths_that_leave_the_release_are_refused` |

The signatures are checked before the manifest is read. A manifest with a wrong signature never reaches the
code that interprets it.

The installed version is accepted again, so a damaged installation can be repaired.

## Try it

Build the tool with `cargo build --release` in `crates/signed-update`. It is then at
`target/release/signed-update`.

The maker, on a computer that is not the web server:

```bash
signed-update new-key everyday
signed-update new-key root
signed-update sign release-1 --product garage-door --version 1 --key everyday.signing-key.json
```

The device, which gets the two public keys at the factory:

```bash
signed-update trust door.json --product garage-door \
  --release-key everyday.public-key.json --root-key root.public-key.json
signed-update check release-1 --trust door.json
```

`check` changes nothing. After installing, `record-installed release-1 --trust door.json` checks again and remembers the
version. The exit status is 0 for accepted, 1 for refused or failed and 2 for wrong use. A script must stop on anything but 0.

A device without an operating system uses the library directly: `TrustStore::check_release` for the manifest,
then `start_check` for each file, fed in parts as they arrive. Write the parts to a spare memory area and start from it only
after `finish` has returned no refusal.

## Replacing a key

Every key has an id, calculated from both of its public halves. A signature names the id of its key, so a device knows which
key to use and nobody can swap one half.

A device trusts two kinds of maker keys:

- A **release key** signs releases. It is used often, so it is the one more likely to be stolen.
- A **root key** signs only a change of keys. It stays offline, for example on a USB stick in a safe.

To replace the release key on doors already in use, publish a **key change**: the new, complete list of keys, signed by the
root key the doors already trust.

```bash
signed-update new-key next
signed-update change-keys change-1.json --product garage-door --number 1 \
  --release-key next.public-key.json --root-key root.public-key.json --key root.signing-key.json
```

The door runs `signed-update accept-key-change change-1.json --trust door.json`. From then on it accepts releases by the new key
and refuses the old one. The test `a_device_in_use_accepts_a_new_release_key_and_drops_the_old_one` shows it, and the
installed version is kept.

- **Key changes are numbered and applied one by one.** A door that was switched off for a year catches up in order, so keep every
  key change available. An old one cannot bring a withdrawn key back.
- **A root key is replaced the same way**, signed by the old one.
- **A list without a release key or without a root key is refused.** It would end all updates for good.
- **A lost root key cannot be replaced from afar.** Put two on the list from the start and keep them in two places.

## Keeping the private key private

- `new-key` refuses to work inside a Git repository, never overwrites a key, and makes the file readable by its owner only.
- No command prints the secret, and the library's debug output shows the id alone.
- `sign` refuses a folder that contains a private key file.
- The file itself is **not encrypted**. Keep it on an encrypted disk or offline. A larger maker uses a hardware
  security module, which this tool does not support.

**Test keys are marked.** `new-key --test-only` writes the mark into the key and its id, and a device that was not set up for tests refuses
such a key everywhere. This is not theoretical: many computers were sold with a firmware test key marked
"DO NOT TRUST", and [nothing in the process stopped it](https://kb.cert.org/vuls/id/455367).

The tests make new test keys on each run. The one signed example in `tests/fixtures` is marked too; its private
keys were deleted after signing. It shows that a later version of the libraries still accepts an older release.

## Signing need not lock the owner out

The same check that stops a thief can stop the person who bought the door from running their own firmware. That is a
choice of the maker, not a property of signatures.

An open device lets its owner add a key of their own:

```bash
signed-update new-key owner
signed-update trust-owner-key owner.public-key.json --trust door.json
```

The door then accepts releases signed by the maker **or** by the owner, and still refuses everybody else. A key
change by the maker does not remove the owner's key. The owner's key signs releases only and cannot
change the maker's keys.

Ask for something only a person at the device can do, such as holding a button inside the garage. Otherwise an attacker on the
network adds a key too. The library cannot check this; the device has to. The maker should say openly whether the device offers it.

Both share one version counter. An owner who installs number 9 gets maker releases from number 9 on.

## Libraries

v10r implements no cryptographic algorithm. Versions are pinned in `Cargo.toml` and `Cargo.lock`. Checked 2027-01-02:

| Crate | Used for | Independent audit |
|---|---|---|
| `ml-dsa` 0.1.3 | ML-DSA-65 | **None.** Its README says it "has never been independently audited" |
| `p384` 0.14.0, with `ecdsa` 0.17.1 | ECDSA on P-384 | **None.** Both READMEs say so |
| `sha2` 0.11.3 | Checksums and key ids | None found |
| `getrandom` 0.4.4 | Random numbers from the operating system, for new keys | None found |
| `zeroize` 1.9.2 | Erasing secrets from memory | None found |
| `serde_json` 1.0.158, `base64ct` 1.8.3, `base16ct` 1.0.0 | Reading and writing the files | None found |

Two unaudited libraries are not as good as an audited one. They fail independently, which is a further reason to ask for both signatures. Earlier
versions of `ml-dsa` had two published flaws,
[one in checking](https://nvd.nist.gov/vuln/detail/CVE-2026-24850) and
[one in signing](https://github.com/advisories/GHSA-hcp2-x6j4-29j7); both are fixed in the pinned version. On the same
day no open entry of the [RustSec advisory database](https://github.com/RustSec/advisory-db) applied to a pinned version.

## Check a change to the crate

`bun run validate` does not compile Rust. Run `bash scripts/signed-update/check.sh` and commit what it writes. It checks format,
lints and tests, then builds the library for a small processor without an operating system, which needs a heap. Only when all
pass does it record the checksum of every file in `check-manifest.json`. A later change without a new run fails in `bun run validate`.
That test trusts the script. Time and memory on a real device were not measured.

## What the checks cannot show

- **That the program is harmless.** A signature says who made it, not that it is good.
- **That the maker's computer is clean.** Whoever controls it while signing gets a genuine signature.
- **That you have the newest version.** Someone who blocks the network keeps a door on its old version, and the door does not
  notice. Showing the date of the last successful check helps.
- **A stolen release key before its key change arrives.** Until then its releases are accepted. The thief can also
  use up the version numbers with a very high one, after which genuine releases count as older.
- **A device whose memory can be written.** The list of trusted keys and the installed version have to sit where
  only the checking code can write. Without secure boot, somebody with a screwdriver replaces the check itself.
- **A swap after the check.** Check the copy that will be run, in a place nobody else can write to.
- **The strength of the algorithms.** The tests show that the code needs both signatures, not that nobody can forge them.

## Related

- [Device link](./device-link.md): how the same garage door recognises its remote control
- [Secure by Design](../../foundation/secure-by-design.md): the seven questions behind this page
- [The Update Framework](https://theupdateframework.io/): a complete, reviewed system for larger projects, with more roles and expiry dates. Prefer it when you can run it
