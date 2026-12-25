---
title: "Asset rights manifest"
description: "Every third-party file the app ships carries one AssetRights record (author, SPDX license, source) owned by the module that uses it, derived into every…"
category: "Truth & Evidence"
---

# Asset rights manifest

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/9 invariants verified, 4 partial · **Risk:** low — the failure mode is an un-credited asset, which the directory comparison turns into a red gate

Every third-party file the app ships carries one AssetRights record (author, SPDX license, source) owned by the module that uses it, derived into every surface that credits it, and gated against the files actually present — metadata presence and shape, never a legal conclusion.

**When to use:** Use when the app ships third-party media — models, photos, fonts, sounds — whose licenses require attribution or restrict use.

**Capabilities:** license metadata · attribution · spdx · asset inventory gate · credits page

[Explore its composition, dependencies, evidence and adoption plan](/ontology/asset-rights-manifest)

## Avoid when

- Every asset is first-party — there is no author to credit and no license to record
- The only third-party code is npm dependencies — their license metadata travels in the package; check it there

## Alternatives

- **REUSE.toml or .license sidecar files** — prefer when the assets are repository files consumed by tools rather than rendered by the app
- **A database rights table filled at upload** — prefer when users upload the assets at runtime, so no module can own the record at build time

## Docs

- [docs/blueprint/integrity/truth.md#asset-rights-manifest](/docs/blueprint/integrity/truth) — The owned record, the gate, and what it deliberately does not prove ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/truth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/truth.md))

## Code

- `src/lib/credits/asset-rights.ts` — AssetRights, requiresAttribution, licenseLabel, creditLine ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/credits/asset-rights.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/credits/asset-rights.ts))
- `src/lib/3d/models.ts` — Owner: Model3D.rights ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/3d/models.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/3d/models.ts))
- `src/lib/3d/parts.ts` — Owner: PartPhoto.rights ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/3d/parts.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/3d/parts.ts))
- `src/lib/credits/registry.ts` — assetCredits derived from the owners ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/credits/registry.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/credits/registry.ts))
- `src/lib/credits/registry.gate.test.ts` — The folder comparison; checks the form of a license id, not the SPDX list ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/credits/registry.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/credits/registry.gate.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/credits/registry.gate.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-record-per-file (partly), no-second-attribution-copy (partly), source-of-truth-gate#one-fact-one-owner (partly), source-of-truth-gate#non-empty-scan (partly) · claims: Every asset credit has an SPDX-shaped license (case-exact for Creative Commons ids) and an https source, and attribution licenses carry a non-empty author. requiresAttribution is true for CC-BY-4.0 and CC-BY-SA-2.0, false for CC0-1.0 and LicenseRef-PublicDomain, and at least one shipped asset requires attribution. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/credits/registry.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/credits/registry.gate.test.ts))

## Proof

- [`/credits`](/credits) (app route, no showcase) — Models & Photos section, rendered from assetCredits

## Invariants

- `one-record-per-file` [partially verified] Every shipped third-party file has exactly one rights record, owned by the module that uses it.
- `no-second-attribution-copy` [partially verified] No second attribution copy lives beside the files — the record is derived into every surface.
- `attribution-rendered` [not verified] A license that requires attribution is rendered wherever the asset is credited.
- `not-legal-conclusion` [not verified] Rights metadata is never presented as a legal conclusion.

Inherited from [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) (specializes); the status is this record's own verification:

- `one-fact-one-owner` [partially verified] One fact, one owner. A second writable copy is a defect, not a configuration option.
- `four-copy-kinds` [not verified] Every non-owner copy is typed, imported, generated with a check, or drift-tested — there is no fifth kind.
- `non-empty-scan` [partially verified] A drift test asserts its own scan was non-empty; an empty list must not pass vacuously.
- `exemptions-shrink` [not verified] Exemption lists fail when an entry no longer applies, so allowances only shrink.
- `owner-read-loud` [not verified] Reading the owner succeeds or fails loudly; it never silently substitutes another source.

## Emulation notes

- Gate against the directory, not against the list: listing the files on disk and comparing is what catches the asset added without a record.
- Keep a LicenseRef- id for public-domain marks and proprietary EULAs rather than inventing a pseudo-SPDX string — the gate can then stay a syntax check.
- Say what the check does not prove in the doc and the test header; an inventory that looks like legal review is worse than none.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Source-of-truth gate](/docs/pattern-library/source-of-truth-gate) — One owned rights record per file, derived into every surface and gated against the files present: a source-of-truth gate for attribution.


---

_Machine-readable record: `asset-rights-manifest` in `pattern-library/registry.json`._
