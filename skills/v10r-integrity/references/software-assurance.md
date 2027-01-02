# Software Assurance

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Truth & Evidence · **Tier:** deep · **Maturity (derived):** demonstrated · 0/4 invariants verified, 4 partial · **Risk:** low — a review discipline; the evidence model and the tests carry the code

Knowing, with stated confidence, that software does what it is specified to do (verification) and that what it does is fit for its use (validation). Testing is a method that serves both; formal verification proves specified properties of a model; evidence carries its scope, provenance, freshness and limits. Neither passing tests nor a proof alone shows universal correctness or fitness for use, so every claim names its kind, its scope and what it leaves open.

**When to use:** Read before calling a change done, verified or proven; when choosing what evidence a change needs; when reporting a result, a maturity or an acceptance; and before adding a heavier method such as property-based testing, model checking or proof.

**Capabilities:** verification and validation apart · scoped evidence · freshness of evidence · derived maturity · risk-proportionate evidence

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/software-assurance)

## Avoid when

- A throwaway spike whose result is discarded: run it and look; recording evidence for it costs more than it protects
- The question is only whether people want the thing at all: that is product discovery, and evidence of conformance answers nothing yet

## Alternatives

- **A test-coverage target** — prefer when a team needs one coarse signal of untested code and accepts that coverage says nothing about what the assertions check
- **A certification standard's assurance case (DO-178C, IEC 61508, ISO 26262)** — prefer when a regulator or contract requires it; it is the same discipline with a prescribed form

## Docs

- `docs/foundation/software-assurance.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/software-assurance.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/software-assurance.md))
- `docs/blueprint/testing/strategy.md` — What earns a test here, and the rules the suite follows ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/testing/strategy.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/testing/strategy.md))

## Code

- `pattern-library/evidence/derive-maturity.ts` — Maturity derived from applicable, fresh, scoped evidence; never authored ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/evidence/derive-maturity.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/evidence/derive-maturity.ts))
- `pattern-library/evidence/evidence-model.ts` — The facets of evidence kept apart: reference, kind, scope, result, provenance, identity, freshness ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/evidence/evidence-model.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/evidence/evidence-model.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `pattern-library/evidence/derive-maturity.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers scope-stated (partly), fresh-only (partly), demonstration-not-verification (partly), absence-not-proof (partly) · claims: The registry's derived maturity counts only applicable evidence: fresh, passed, scoped, observed in its declared environments; demonstrations never verify, and a record with no invariants is never proven. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/evidence/derive-maturity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/evidence/derive-maturity.test.ts))

## Invariants

- `scope-stated` [partially verified] Evidence counts only for the scope it states (the invariants or claims it covers, the environments it ran in); a result with no stated scope supports nothing, and partial coverage never stands for the whole.
- `fresh-only` [partially verified] Evidence about code or a claim that changed since it ran is stale and supports nothing until it runs again.
- `demonstration-not-verification` [partially verified] A demonstration (a showcase, a measurement, a live check) shows behaviour under stated conditions and never verifies an invariant.
- `absence-not-proof` [partially verified] A claim with no executed evidence is unassessed, never true: a check that did not run is not a pass, and a record with no invariants is never proven.

## Emulation notes

- List the evidence the project already produces and label each row verification, validation or both, with what it covers and what it leaves open; that table is the start of the discipline, not a new tool.
- Make every result carry its scope (claim, environment, revision); a green run without one supports nothing, and a stale one is re-run, not reused.
- Keep validation distinct: acceptance by the people who use it, observation in use, evaluations on real tasks; no amount of verification stands in for it.
- Choose evidence by risk (Risk-Proportionate Assurance): the least costly sufficient combination, never fewer than the mandatory checks.
- Report a maturity or a proof with its meaning: in this registry proven means every declared invariant verified by applicable machine checks, not mathematical proof.

## Relationships

**References (context only, never a step)**

- [Testing infrastructure](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/testing-infrastructure.md) — The lanes and gates that produce most verification evidence here; assurance says what each result is evidence of.
- [Evidence status dimensions](evidence-status-dimensions.md) — Keeps a claim's evidence status apart from its other dimensions, so a verified claim and a true one are never the same field.
- [Formal verification](formal-verification.md) — The strongest rung of the evidence ladder, performed for the few properties whose risk earns its cost.
- [Cost-Efficient Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/cost-efficient-design.md) — Assurance has a build, run and maintenance cost; the least costly sufficient evidence is chosen like any other resource.
- [Performance budget and ratchet](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/performance-budget-ratchet.md) — Verification of a resource contract on the built output, the evidence a byte ceiling leaves on every build.

**Specialized by**

- [Risk-Proportionate Assurance](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/risk-proportionate-assurance.md)

**Referenced by**

- [Comment-Free Codebase](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/comment-free-codebase.md)
- [Self-Expressive Refactoring](self-expressive-refactoring.md)
- [Resource-Adaptive Architecture](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/resource-adaptive-architecture.md)
- [Data Meaning Efficiency](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/data-meaning-efficiency.md)
- [Formal verification](formal-verification.md)
- [Testing with simulated users](testing-with-simulated-users.md)
- [Secure by Design](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/secure-by-design.md)


---

_Machine-readable record: `software-assurance` in `pattern-library/registry.json`._
