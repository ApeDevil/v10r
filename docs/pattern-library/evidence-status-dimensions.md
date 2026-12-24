---
title: "Evidence status dimensions"
description: "\"How sure are we?\" is several questions — what the evidence suggests, how far we looked, who produced it and how confident they were, whether the reference…"
category: "Truth & Evidence"
---

# Evidence status dimensions

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/5 invariants verified, 5 partial · **Risk:** low — a modelling discipline; the cost is more fields where one number was tempting

"How sure are we?" is several questions — what the evidence suggests, how far we looked, who produced it and how confident they were, whether the reference still resolves, and when it goes stale — each stored in its own field, never merged into one score.

**When to use:** Use when a system reports findings a person will act on: aggregated external lookups, AI-proposed values, citations, verification grades, performance verdicts.

**Capabilities:** coverage reporting · confidence vs acceptance · citation grounding status · machine-checkable maturity grade · targets vs ratchets · freshness tracking

[Explore its composition, dependencies, evidence and adoption plan](/ontology/evidence-status-dimensions)

## Avoid when

- The value is internal and nobody reads it as evidence — a cache-hit flag needs no confidence model
- One boolean is honestly the whole story, with no partial coverage and no producer whose confidence differs from acceptance

## Alternatives

- **A single composite score** — prefer when ranking candidates internally where no one acts on the number itself — never as a stored or displayed status

## Docs

- [docs/blueprint/integrity/truth.md#evidence-status-dimensions](/docs/blueprint/integrity/truth) — The dimensions, the v10r field for each, and the naming rule ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/truth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/truth.md))

## Code

- `src/lib/name-check/report.ts` — NameConflictSignal vs NameCoverageStatus — signal and coverage as separate fields, no verdict ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/name-check/report.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/name-check/report.ts))
- `src/lib/schemas/image-metadata.ts` — fieldProvenance (who wrote it) kept apart from the model's confidence tier ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/image-metadata.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/image-metadata.ts))
- `src/lib/types/turn-trace.ts` — TurnItemState: available → considered → included → executed → cited; inclusion never claims influence ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/types/turn-trace.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/types/turn-trace.ts))
- `src/lib/server/ai/catalog-citations.ts` — exists / drifted / none for cited routes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/catalog-citations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/catalog-citations.ts))
- `pattern-library/schema.ts` — PatternMaturity: a grade only as fine as a machine can check ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/schema.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/schema.ts))
- `src/lib/server/perf/budgets.ts` — Targets (reported) vs ratchets (gated) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/name-check/signal.test.ts` — partially verifies (passed, current) · covers distinct-dimension-fields (partly), evidence-not-conclusion-names (partly), missing-coverage-recorded (partly) · claims: An exact live trademark in territory and category is strong with four named reasons; unknown or related category is potential; expired or other-territory marks are similar. An exact active company in territory lifts to potential, a similar company stays similar, and a registered exact domain becomes potential only with web usage. territoryRelevance treats EU marks as covering member states and maps Nice classes to same/possibly/unrelated/unknown for the chosen category. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/signal.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/signal.test.ts))
- unit-test `src/lib/schemas/image-metadata.test.ts` — partially verifies (passed, current) · covers confidence-not-acceptance (partly), distinct-dimension-fields (partly) · claims: The save schema requires a non-blank title and alt text, rejects unknown categories, more than 25 keywords and out-of-range GPS, and defaults caption and includeLocation. analysisIsEmpty is true only when every content field is empty, and emptyImageMetadata passes the save schema once title and alt text are filled. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/image-metadata.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/image-metadata.test.ts))
- unit-test `src/lib/server/ai/catalog-citations.test.ts` — partially verifies (passed, current) · covers evidence-not-conclusion-names (partly) · claims: A tool-surfaced path is exists, a real but unsurfaced path is drifted, an invented path is none, after normalising locale prefix and anchor and deduping repeats. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/catalog-citations.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/catalog-citations.test.ts))
- unit-test `src/lib/server/perf/budgets.test.ts` — partially verifies (passed, current) · covers machine-verifiable-grades (partly), distinct-dimension-fields (partly) · claims: Every budget has warn below fail, a lab/field kind and a note; threshold values fall in the better band; every Web Vitals metric maps to a field budget and an unknown metric maps to null. hasEnoughSamples gates at MIN_SAMPLES_FOR_P75. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.test.ts))
- unit-test `src/lib/server/patterns/registry.test.ts` — supports claims only (passed, current; covers no invariant) · claims: parseRegistry accepts the committed registry and rejects deep cards without avoid_when, needs outside the closed vocabulary or missing their condition/reason/pin, duplicate needs, an unknown format, and alternatives without approach or prefer_when. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/patterns/registry.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/patterns/registry.test.ts))
- unit-test `src/lib/server/name-check/check.test.ts` (4 selected test groups) — partially verifies (passed, current) · covers missing-coverage-recorded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/name-check/check.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/name-check/check.test.ts))

## Proof

- [`/showcases/name-check`](/showcases/name-check) — Signal, reasons and per-source coverage rendered side by side

## Invariants

- `distinct-dimension-fields` [partially verified] Distinct dimensions get distinct fields; a score merging confidence, coverage, provenance and freshness is never stored.
- `machine-verifiable-grades` [partially verified] A grade is only as fine as a machine can verify — self-declared rungs rot.
- `evidence-not-conclusion-names` [partially verified] Names describe the evidence, not a conclusion: signal, coverage, drifted — never safe, verified or valid.
- `confidence-not-acceptance` [partially verified] Self-reported confidence never stands in for acceptance; the model's tier and the human's approval are separate facts.
- `missing-coverage-recorded` [partially verified] Missing coverage is a recorded value, not an absence — an unanswered source is counted as unanswered.

## Emulation notes

- Start from the question a reader will ask next ("did all sources answer?", "did a human check this?") and give each its own field; the merged score is what is left when nobody asked.
- Name the type before the UI: once a field is called `verdict` or `safe`, the interface will present it as a conclusion no matter what the docs say.
- Keep the grade coarse enough that a machine can derive it. v10r derives maturity from recorded runs; no record states its own.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)
- [Software Assurance](/docs/pattern-library/software-assurance)
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract)


---

_Machine-readable record: `evidence-status-dimensions` in `pattern-library/registry.json`._
