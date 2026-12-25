---
title: "Reproducible artifact build"
description: "Committed generated artifacts are proven current by the gate: regenerate-and-diff (missing and orphan outputs included) when the generator can run there, an…"
category: "Derivation & Provenance"
---

# Reproducible artifact build

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Derivation & Provenance · **Tier:** deep · **Maturity (derived):** demonstrated · 1/5 invariants verified, 2 partial · **Risk:** low — the check is cheap; the failure mode is a generator added without one

Committed generated artifacts are proven current by the gate: regenerate-and-diff (missing and orphan outputs included) when the generator can run there, an SLSA-shaped manifest of input/output digests plus a pinned toolchain when it cannot — each artifact labelled bit-for-bit or input-addressed.

**When to use:** Use for any generated output committed to the repo or shipped as a file: generated docs and indexes, snapshots, compiled binaries, vendored builds.

**Capabilities:** generated artifact check · build manifest · digest verification · orphan output detection · pinned toolchain · reproducibility labelling

[Explore its composition, dependencies, evidence and adoption plan](/ontology/reproducible-artifact-build)

## Avoid when

- The output is rebuilt on every deploy and never committed — the deploy itself is the regeneration
- The generator is nondeterministic and its output cannot be made stable — record its inputs (input-addressed) instead of diffing bytes

## Alternatives

- **Signed provenance (SLSA L2+, in-toto)** — prefer when third parties consume and must independently verify the artifact
- **Byte-diffing a pinned-container rebuild in the gate** — prefer when the toolchain can run in CI cheaply — stronger than a manifest, which only proves the files match what was hashed

## Docs

- [docs/blueprint/integrity/derivation.md#reproducible-artifact-build](/docs/blueprint/integrity/derivation) — Which proof each case gets, and bit-for-bit vs input-addressed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/derivation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/derivation.md))

## Code

- `scripts/patterns/build-derived.ts` — Regenerate-and-diff; finds orphans among the *.md files of one folder ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/patterns/build-derived.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/patterns/build-derived.ts))
- `scripts/mcp/build-public-excerpts.ts` — Single-file byte-compared snapshot ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/mcp/build-public-excerpts.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/mcp/build-public-excerpts.ts))
- `scripts/wasm/build.sh` — Pinned-digest container build that writes the manifest ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/wasm/build.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/wasm/build.sh))
- `src/lib/wasm/kernel/build-manifest.json` — Image digest, bindgen version, input and output sha256 ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel/build-manifest.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel/build-manifest.json))
- `src/lib/wasm/kernel-manifest.test.ts` — Checks the manifest where the generator cannot run ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-manifest.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/wasm/kernel-manifest.test.ts` — verifies (passed, current) · covers committed-artifact-gated (partly), check-missing-orphans (partly), toolchain-digest-pinned · claims: The sha256 of every input and output listed in build-manifest.json equals the recorded hash, and the bindgen version and RUST_IMAGE string agree across Cargo.toml, build.sh and the manifest. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/wasm/kernel-manifest.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/wasm/kernel-manifest.test.ts))
- unit-test `src/lib/server/perf/snapshot.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers committed-artifact-gated (partly) · claims: Every lab-snapshot metric stays within its accepted ceiling, every ceiling names a measured metric, and every target metric is scored against a defined budget. snapshot.json must come from a production build and carry a generatedAt timestamp and a gitSha; an unparseable timestamp counts as infinitely stale. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/snapshot.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/snapshot.gate.test.ts))
- unit-test `src/lib/server/mcp/patterns/excerpts.test.ts` — partially verifies (passed, current) · covers committed-artifact-gated (partly), check-missing-orphans (partly) · claims: The excerpt allowlist equals its pure derivation from deep-tier registry refs, and the bundled snapshot holds every allowlisted path and no other. readAllowlistedExcerpt serves only allowlisted snapshot paths, refuses non-allowlisted, secret-looking, absolute and traversal paths, and caps returned lines. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/mcp/patterns/excerpts.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/mcp/patterns/excerpts.test.ts))

## Invariants

- `committed-artifact-gated` [partially verified] A committed artifact is checked by the gate; a generator with no check is an unbound mirror.
- `check-missing-orphans` [partially verified] --check fails on missing and orphaned outputs, not only on changed bytes.
- `no-clock-network` [not verified] Generators read neither the clock nor the network and iterate in a declared order.
- `toolchain-digest-pinned` [verified] The toolchain is pinned in both cases: by lockfile version where the gate regenerates, by digest and not by tag in a manifest, which carries no wall-clock time.
- `proof-labelled` [not verified] Each artifact is labelled with the proof it actually has — bit-for-bit, manifest-matched, or input-addressed.

## Emulation notes

- Choose the proof by asking whether the gate can run the generator; only fall back to a manifest when it cannot, because a manifest proves "files match what was hashed", not "a rebuild would match".
- Write the manifest last, after every output is in place, so an interrupted build cannot leave a manifest describing outputs that never landed.
- Say the limits in the check's own header, as kernel-manifest.test.ts does — the next reader will otherwise assume it proves semantics.
- A build's identity comes from its inputs (commit, lockfile, pinned toolchain), never from the clock: here the version stamp fell back to Date.now() unless the commit was pinned. Test it with a no-change rebuild and count the output files that changed; few changed files is not proof of bit-for-bit reproducibility or of smaller uploads.
- Byte equality on another machine also needs no absolute path in the output and one line ending: mark generated text `-text` or `eol=lf` in .gitattributes, or a Windows checkout differs.

## Relationships

**Built on by**

- [Pattern Index](/docs/pattern-library/pattern-index)
- [Agent Skills generated from the pattern registry](/docs/pattern-library/agent-skills)

**Referenced by**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `reproducible-artifact-build` in `pattern-library/registry.json`._
