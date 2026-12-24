---
title: "Risk-Proportionate Assurance"
description: "Choose the least costly combination of evidence sufficient for the risk of a change, read from its consequence, likelihood and exposure, uncertainty…"
category: "Truth & Evidence"
---

# Risk-Proportionate Assurance

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Truth & Evidence · **Tier:** light · **Maturity (derived):** planned · 0/4 invariants verified · **Risk:** low — a review discipline; it never removes a mandatory check

Choose the least costly combination of evidence sufficient for the risk of a change, read from its consequence, likelihood and exposure, uncertainty, reversibility, detectability, blast radius and the lifecycle cost of the evidence. Climb from review and example tests through gates, property-based testing and model checking to proof only as far as the risk requires; state the residual risk and reassess on change. It adds evidence, never removes a mandatory check, security control or human approval.

**When to use:** Read when deciding what evidence a change needs: a low-risk reversible UI change against security and authorization, data integrity, money or an irreversible operation; and when reassessing a decision after the code, the data or the exposure changed.

**Capabilities:** risk reading by seven factors · evidence ladder · decision guide · residual risk stated

[Explore its composition, dependencies, evidence and adoption plan](/ontology/risk-proportionate-assurance)

## Avoid when

- A rule already decides (a required gate, a protected path, an approval): apply it; there is nothing to weigh

## Alternatives

- **A fixed test policy for every change** — prefer when changes are uniform in risk and the policy is cheap to satisfy

## Docs

- [docs/foundation/software-assurance.md](/docs/foundation/software-assurance) — Risk factors, four changes worked from risk to evidence, the evidence ladder, the decision guide; a risk that cannot be read counts as high ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/software-assurance.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/software-assurance.md))

## Invariants


Inherited from [Software Assurance](/docs/pattern-library/software-assurance) (specializes); the status is this record's own verification:

- `scope-stated` [not verified] Evidence counts only for the scope it states (the invariants or claims it covers, the environments it ran in); a result with no stated scope supports nothing, and partial coverage never stands for the whole.
- `fresh-only` [not verified] Evidence about code or a claim that changed since it ran is stale and supports nothing until it runs again.
- `demonstration-not-verification` [not verified] A demonstration (a showcase, a measurement, a live check) shows behaviour under stated conditions and never verifies an invariant.
- `absence-not-proof` [not verified] A claim with no executed evidence is unassessed, never true: a check that did not run is not a pass, and a record with no invariants is never proven.

## Relationships

**Specializes (its invariants hold here; it is never built twice)**

- [Software Assurance](/docs/pattern-library/software-assurance) — The discipline's rule for choosing evidence: it keeps every invariant of scoped, fresh evidence and adds how much of it a change needs, read from its risk.

**References (context only, never a step)**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Evidence is a resource with a lifecycle cost; the least costly sufficient combination is the seven questions applied to assurance.
- [Testing infrastructure](/docs/pattern-library/testing-infrastructure) — The lower rungs of the ladder: example tests, database tests and source-scanning gates.
- [Formal verification](/docs/pattern-library/formal-verification) — The top rung, reached only when the risk of an unbounded, severe and silent failure earns its cost.

**Referenced by**

- [Self-Expressive Refactoring](/docs/pattern-library/self-expressive-refactoring)


---

_Machine-readable record: `risk-proportionate-assurance` in `pattern-library/registry.json`._
